<script>
  /**
   * An event of the connected Google or Outlook calendar, or a new one:
   * title, time, and for Google also the calendar, colour, busy/free,
   * visibility, place, description, reminders and guests, like Google
   * Calendar's own dialog. Changes go straight to that calendar.
   */
  import TimeField from './TimeField.svelte';
  import { externalEventOpen } from '../stores/externalEvent.js';
  import { isDeleteKey } from '../actions/deleteKey.js';
  import { updateExternalEvent, deleteExternalEvent, createExternalEvent, respondToEvent, calendarBusy, writableCalendars } from '../services/calendarSync/index.js';
  import { EVENT_COLORS, REPEATS } from '../services/calendarSync/google.js';
  import { dateKey, addDays } from '../data/dates.js';
  import { toMinutes, fromMinutes } from '../data/planning.js';
  import { UNITS, METHODS, timedParts, fromTimedParts, allDayParts, fromAllDayParts, remindersText } from '../data/reminders.js';
  import { toast } from '../stores/toast.js';
  import Modal from './Modal.svelte';
  import DatePicker from './DatePicker.svelte';
  import Icon from './Icon.svelte';

  const STATUS = {
    accepted: { label: 'Zugesagt', tone: 'yes' },
    declined: { label: 'Abgesagt', tone: 'no' },
    tentative: { label: 'Vielleicht', tone: 'maybe' },
    needsAction: { label: 'Keine Antwort', tone: 'open' },
  };
  const VISIBILITY = [
    { value: 'default', label: 'Standardsichtbarkeit' },
    { value: 'public', label: 'Öffentlich' },
    { value: 'private', label: 'Privat' },
  ];
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  let title = '';
  let day = '';
  let lastDay = '';
  let from = '';
  let to = '';
  let allDay = false;
  let busy = false;
  let confirmDelete = false;
  let current = null;
  // Google only
  let calendarId = '';
  let colorId = '';
  let free = false;
  let visibility = 'default';
  let location = '';
  let description = '';
  let reminders = []; // [{method, amount, unit, days, time}]
  let remindersTouched = false;
  let guests = [];
  let guestsTouched = false;
  let guestInput = '';
  let guestError = '';
  let notify = true;
  let repeat = '';
  let repeatUntil = '';
  let answer = '';

  const ANSWERS = [
    { value: 'accepted', label: 'Ja' },
    { value: 'tentative', label: 'Vielleicht' },
    { value: 'declined', label: 'Nein' },
  ];

  $: ev = $externalEventOpen;
  $: if (ev !== current) init(ev);
  $: isNew = !!ev?.draft;
  $: rich = ev?.provider === 'google';
  $: canEdit = isNew || !!ev?.editable;
  $: cals = rich ? writableCalendars($calendarBusy, 'google') : [];
  $: allCals = $calendarBusy?.calendars?.google || [];
  $: cal = allCals.find((c) => c.id === (calendarId || ev?.calendarId)) || cals.find((c) => c.id === calendarId) || null;
  $: defaults = cal?.defaultReminders || ev?.defaultReminders || [];
  $: canMove = rich && !isNew && canEdit && !ev?.recurring && cals.some((c) => c.id === ev?.calendarId);
  $: dot = (colorId && EVENT_COLORS[colorId]?.hex) || cal?.color || ev?.calendarColor || 'var(--ink-3)';

  function rowFrom(r, whole) {
    const t = timedParts(r.minutes);
    const a = allDayParts(r.minutes);
    return { method: r.method || 'popup', amount: whole ? a.days : t.amount, unit: t.unit, days: a.days, time: a.time };
  }

  function init(next) {
    current = next;
    confirmDelete = false;
    busy = false;
    guestInput = '';
    guestError = '';
    remindersTouched = false;
    guestsTouched = false;
    notify = true;
    repeat = '';
    repeatUntil = '';
    answer = next?.response || '';
    if (!next) return;
    title = next.title || '';
    allDay = !!next.allDay;
    if (allDay) {
      day = next.date;
      lastDay = next.endDate && next.endDate > next.date ? addDays(next.endDate, -1) : next.date;
      from = '09:00';
      to = '10:00';
    } else if (next.draft) {
      day = next.date;
      lastDay = day;
      from = next.from || '09:00';
      to = next.to || fromMinutes(Math.min(24 * 60 - 1, (toMinutes(from) ?? 540) + 60));
    } else {
      const s = new Date(next.startIso || next.start);
      const e = new Date(next.endIso || next.end);
      day = dateKey(s);
      lastDay = day;
      from = fromMinutes(s.getHours() * 60 + s.getMinutes());
      to = dateKey(e) === day ? fromMinutes(e.getHours() * 60 + e.getMinutes()) : '23:59';
    }
    calendarId = next.calendarId || writableCalendars($calendarBusy, 'google')[0]?.id || 'primary';
    colorId = next.colorId || '';
    free = !!next.free;
    visibility = next.visibility || 'default';
    location = next.location || '';
    description = next.description || '';
    if (next.draft) {
      repeat = next.repeat || '';
      guestsTouched = !!next.guests?.length;
    }
    guests = (next.guests || []).map((g) => ({ ...g }));
    const r = next.reminders;
    const list = next.draft && next.reminderMinutes != null ? (next.reminderMinutes === 'none' ? [] : [{ method: 'popup', minutes: next.reminderMinutes }]) : !r || r.useDefault ? next.defaultReminders || defaultsOf(calendarId) : r.overrides;
    reminders = (list || []).map((x) => rowFrom(x, allDay));
    if (next.draft && next.reminderMinutes != null) remindersTouched = true;
  }

  function defaultsOf(id) {
    return ($calendarBusy?.calendars?.google || []).find((c) => c.id === id)?.defaultReminders || [];
  }

  // A new event follows the chosen calendar's own reminders until changed.
  function pickCalendar(id) {
    calendarId = id;
    if (!remindersTouched && (isNew || ev?.reminders?.useDefault !== false)) reminders = defaultsOf(id).map((x) => rowFrom(x, allDay));
  }

  function toggleAllDay() {
    reminders = reminders.map((r) => {
      const minutes = rowMinutes(r, !allDay);
      return rowFrom({ method: r.method, minutes }, allDay);
    });
  }

  function rowMinutes(r, whole = allDay) {
    return whole ? fromAllDayParts(r.days ?? r.amount, r.time) : fromTimedParts(r.amount, r.unit);
  }

  function addReminder() {
    remindersTouched = true;
    reminders = [...reminders, allDay ? { method: 'popup', amount: 1, unit: 'days', days: 1, time: '09:00' } : { method: 'popup', amount: 30, unit: 'minutes', days: 1, time: '09:00' }];
  }

  function removeReminder(i) {
    remindersTouched = true;
    reminders = reminders.filter((_, j) => j !== i);
  }

  function touchReminders() {
    remindersTouched = true;
    reminders = reminders;
  }

  function addGuest() {
    const list = guestInput
      .split(/[,;\s]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (!list.length) return;
    const bad = list.find((x) => !EMAIL.test(x));
    if (bad) {
      guestError = `«${bad}» ist keine E-Mail-Adresse.`;
      return;
    }
    const known = new Set(guests.map((g) => g.email.toLowerCase()));
    const fresh = list.filter((x) => !known.has(x.toLowerCase())).map((email) => ({ email, name: '', status: 'needsAction', organizer: false, self: false, optional: false, fresh: true }));
    guests = [...guests, ...fresh];
    guestInput = '';
    guestError = '';
    if (fresh.length) guestsTouched = true;
  }

  function removeGuest(i) {
    guests = guests.filter((_, j) => j !== i);
    guestsTouched = true;
  }

  function guestKey(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      addGuest();
    }
  }

  $: label = ev?.source === 'Outlook' ? 'Outlook' : 'Google Kalender';
  $: startMin = toMinutes(from);
  $: endMin = toMinutes(to);
  $: canSave = canEdit && !!title.trim() && !!day && (!repeat || !repeatUntil || repeatUntil >= day) && (allDay ? lastDay >= day : startMin != null && endMin != null && endMin > startMin);
  $: invitesNew = guests.some((g) => g.fresh);

  function close() {
    externalEventOpen.set(null);
  }

  function payload() {
    const base = { title: title.trim(), date: day, endDate: addDays(lastDay || day, 1), startMin, endMin, allDay };
    if (!rich) return base;
    if (guestInput.trim()) addGuest();
    const extra = { calendarId, colorId, free, visibility, location: location.trim(), description };
    if (remindersTouched || isNew) extra.reminders = { useDefault: false, overrides: reminders.map((r) => ({ method: r.method, minutes: rowMinutes(r) })) };
    if (isNew && repeat) extra.repeat = { every: repeat, until: repeatUntil };
    if (isNew && !remindersTouched) extra.reminders = { useDefault: true };
    if (guestsTouched) {
      extra.guests = guests.map(({ email, optional, status }) => ({ email, optional, status }));
      extra.notify = notify;
    }
    return { ...base, ...extra };
  }

  async function save() {
    if (!canSave || busy) return;
    const next = payload();
    if (guestError) return;
    busy = true;
    try {
      if (isNew) {
        await createExternalEvent(ev.provider || 'google', next);
        toast(`Termin in ${cal?.name || label} eingetragen`);
      } else {
        await updateExternalEvent(ev, next);
        toast(`Termin in ${label} geändert`);
      }
      close();
    } catch (e) {
      toast(e?.message || (isNew ? 'Eintragen fehlgeschlagen.' : 'Ändern fehlgeschlagen.'));
      busy = false;
    }
  }

  async function respond(value) {
    if (busy || answer === value) return;
    const before = answer;
    answer = value;
    busy = true;
    try {
      await respondToEvent(ev, value);
      toast(value === 'accepted' ? 'Zugesagt' : value === 'declined' ? 'Abgesagt' : 'Mit «Vielleicht» geantwortet');
      close();
    } catch (e) {
      answer = before;
      toast(e?.message || 'Antwort konnte nicht gesendet werden.');
      busy = false;
    }
  }

  /** Entf: first press asks «Wirklich löschen?», the second deletes (no undo in Google/Outlook). */
  function deleteKey(event) {
    if (!ev || isNew || ev.deletable === false || !isDeleteKey(event)) return;
    event.preventDefault();
    remove();
  }

  async function remove() {
    if (busy) return;
    if (!confirmDelete) {
      confirmDelete = true;
      return;
    }
    busy = true;
    try {
      await deleteExternalEvent(ev);
      toast(`Termin in ${label} gelöscht`);
      close();
    } catch (e) {
      toast(e?.message || 'Löschen fehlgeschlagen.');
      busy = false;
    }
  }
</script>

<svelte:window on:keydown={deleteKey} />

<Modal open={!!ev} title={isNew ? 'Neuer Termin' : canEdit ? 'Termin bearbeiten' : 'Termin'} wide={rich} focusDialog={!isNew} on:close={close}>
  {#if ev}
    <div class="stack">
      {#if !isNew}
        <p class="src muted small">
          {#if rich}<i class="dot" style:background={dot} aria-hidden="true"></i>{/if}
          Aus {label}{rich && ev.calendarName ? ` · ${ev.calendarName}` : ''}{ev.recurring ? ' · Serientermin: Änderungen gelten nur für diesen Tag' : ''}
        </p>
      {/if}
      {#if ev.canRespond}
        <div class="rsvp" role="group" aria-label="Nimmst du teil?">
          <span class="rsvp-q">Nimmst du teil?</span>
          {#each ANSWERS as a (a.value)}
            <button class="chip" class:is-active={answer === a.value} type="button" aria-pressed={answer === a.value} disabled={busy} on:click={() => respond(a.value)}>{a.label}</button>
          {/each}
        </div>
      {/if}
      <label class="field">
        <span>Titel</span>
        <input class="input" bind:value={title} disabled={!canEdit} data-autofocus placeholder={isNew ? 'Titel hinzufügen' : ''} />
      </label>
      <label class="check">
        <input type="checkbox" bind:checked={allDay} disabled={!canEdit} on:change={toggleAllDay} />
        <span>Ganztägig</span>
      </label>
      {#if allDay}
        <div class="row">
          <label class="field"><span>Von</span><DatePicker bind:value={day} required disabled={!canEdit} /></label>
          <label class="field"><span>Bis</span><DatePicker bind:value={lastDay} required disabled={!canEdit} /></label>
        </div>
      {:else}
        <div class="row three">
          <label class="field"><span>Tag</span><DatePicker bind:value={day} required disabled={!canEdit} /></label>
          <label class="field"><span>Beginn</span><TimeField bind:value={from} disabled={!canEdit} /></label>
          <label class="field"><span>Ende</span><TimeField bind:value={to} disabled={!canEdit} /></label>
        </div>
      {/if}

      {#if rich && isNew}
        <div class="opt">
          <span class="opt-icon" title="Wiederholen"><Icon name="refresh" size={17} /></span>
          <div class="opt-body inline">
            <select class="select narrow" aria-label="Wiederholen" bind:value={repeat}>
              {#each REPEATS as r (r.value)}<option value={r.value}>{r.label}</option>{/each}
            </select>
            {#if repeat}
              <span class="muted small">bis</span>
              <span class="until"><DatePicker bind:value={repeatUntil} ariaLabel="Wiederholen bis" /></span>
            {/if}
          </div>
        </div>
      {/if}
      {#if rich}
        <div class="opt">
          <span class="opt-icon" title="Kalender"><Icon name="calendar" size={17} /></span>
          <div class="opt-body inline">
            {#if isNew || canMove}
              <select class="select narrow cal-pick" aria-label="Kalender" value={calendarId} on:change={(e) => pickCalendar(e.currentTarget.value)}>
                {#each cals as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
              </select>
            {:else}
              <span class="plain">{ev.calendarName || 'Hauptkalender'}</span>
            {/if}
            {#if canEdit}
              <span class="swatch" style:background={dot} aria-hidden="true"></span>
              <select class="select narrow" aria-label="Farbe" bind:value={colorId}>
                <option value="">Kalenderfarbe</option>
                {#each Object.entries(EVENT_COLORS) as [id, c] (id)}<option value={id}>{c.name}</option>{/each}
              </select>
            {/if}
          </div>
        </div>

        {#if canEdit}
          <div class="opt">
            <span class="opt-icon" title="Verfügbarkeit"><Icon name="clock" size={17} /></span>
            <div class="opt-body inline">
              <select class="select narrow" aria-label="Verfügbarkeit" value={free ? 'free' : 'busy'} on:change={(e) => (free = e.currentTarget.value === 'free')}>
                <option value="busy">Beschäftigt</option>
                <option value="free">Verfügbar</option>
              </select>
              <select class="select narrow" aria-label="Sichtbarkeit" bind:value={visibility}>
                {#each VISIBILITY as v (v.value)}<option value={v.value}>{v.label}</option>{/each}
              </select>
            </div>
          </div>
        {/if}

        <div class="opt">
          <span class="opt-icon" title="Erinnerungen"><Icon name="bell" size={17} /></span>
          <div class="opt-body">
            {#if !canEdit}
              <span class="plain">{remindersText(ev.reminders, defaults, allDay)}</span>
            {:else}
              {#each reminders as r, i (i)}
                <div class="rem">
                  <select class="select narrow" aria-label="Art der Erinnerung" bind:value={r.method} on:change={touchReminders}>
                    {#each METHODS as m (m.value)}<option value={m.value}>{m.label}</option>{/each}
                  </select>
                  {#if allDay}
                    <input class="input num mono" type="number" min="0" max="28" aria-label="Tage vorher" bind:value={r.days} on:input={touchReminders} />
                    <span class="muted small">Tage vorher um</span>
                    <span class="time"><TimeField ariaLabel="Uhrzeit" bind:value={r.time} on:change={touchReminders} /></span>
                  {:else}
                    <input class="input num mono" type="number" min="0" aria-label="Wie viel vorher" bind:value={r.amount} on:input={touchReminders} />
                    <select class="select narrow" aria-label="Einheit" bind:value={r.unit} on:change={touchReminders}>
                      {#each UNITS as u (u.value)}<option value={u.value}>{u.label}</option>{/each}
                    </select>
                    <span class="muted small">vorher</span>
                  {/if}
                  <button class="icon-btn" type="button" aria-label="Erinnerung entfernen" on:click={() => removeReminder(i)}><Icon name="x" size={15} /></button>
                </div>
              {/each}
              {#if reminders.length < 5}
                <button class="btn btn-sm btn-ghost add" type="button" on:click={addReminder}><Icon name="plus" size={13} /> Benachrichtigung hinzufügen</button>
              {/if}
            {/if}
          </div>
        </div>

{#if canEdit || guests.length || ev.organizer}
        <div class="opt">
          <span class="opt-icon" title="Gäste"><Icon name="teams" size={17} /></span>
          <div class="opt-body">
            {#if ev.organizer}<p class="muted small org">Eingeladen von {ev.organizer}</p>{/if}
            {#if guests.length}
              <ul class="guests" aria-label="Gäste">
                {#each guests as g, i (g.email)}
                  <li>
                    <span class="g-name">
                      {g.name || g.email}{#if g.self}{' (du)'}{/if}
                      {#if g.organizer}<span class="muted small">{' · Organisator'}</span>{/if}
                      {#if g.name}<span class="muted small g-mail">{g.email}</span>{/if}
                    </span>
                    {#if g.fresh}
                      <span class="g-status open">wird eingeladen</span>
                    {:else}
                      <span class="g-status {STATUS[g.status]?.tone || 'open'}">{STATUS[g.status]?.label || 'Keine Antwort'}</span>
                    {/if}
                    {#if canEdit && !g.organizer && !g.self}
                      <button class="icon-btn" type="button" aria-label={`${g.email} entfernen`} on:click={() => removeGuest(i)}><Icon name="x" size={14} /></button>
                    {/if}
                  </li>
                {/each}
              </ul>
            {:else}
              <p class="muted small none">Keine Gäste eingeladen.</p>
            {/if}
            {#if canEdit}
              <div class="g-add">
                <input class="input" type="email" placeholder="Gäste hinzufügen (E-Mail)" bind:value={guestInput} on:keydown={guestKey} aria-label="Gast per E-Mail hinzufügen" />
                <button class="btn btn-sm" type="button" disabled={!guestInput.trim()} on:click={addGuest}>Hinzufügen</button>
              </div>
              {#if guestError}<p class="g-err small" role="alert">{guestError}</p>{/if}
              {#if guestsTouched}
                <label class="check small">
                  <input type="checkbox" bind:checked={notify} />
                  <span>{invitesNew ? 'Einladungen per E-Mail an die Gäste senden' : 'Gäste per E-Mail über die Änderung informieren'}</span>
                </label>
              {/if}
            {/if}
          </div>
        </div>

        {/if}

        {#if canEdit}
          <label class="field">
            <span>Ort</span>
            <input class="input" bind:value={location} placeholder="Ort hinzufügen" />
          </label>
          <label class="field">
            <span>Beschreibung</span>
            <textarea class="textarea" rows="3" bind:value={description} placeholder="Beschreibung hinzufügen"></textarea>
          </label>
        {:else}
          {#if location}<p class="ro"><span class="muted small">Ort</span> {location}</p>{/if}
          {#if description}<p class="ro desc">{description}</p>{/if}
        {/if}
      {/if}

      {#if !isNew && !canEdit}
        <p class="muted small">
          {ev.deletable === false ? 'Aus einem Kalender, den du nur ansehen kannst (zum Beispiel Feiertage).' : ev.canRespond ? 'Zeit und Ort kann nur die einladende Person ändern.' : 'Eine Einladung von jemand anderem: nur löschen ist möglich.'}
        </p>
      {/if}
      {#if !isNew}
        <div class="actions">
          {#if ev.link}<a class="btn btn-sm btn-ghost" href={ev.link} target="_blank" rel="noopener">In {label} öffnen</a>{/if}
          {#if ev.deletable !== false}
            <button class="btn btn-sm btn-ghost danger" type="button" disabled={busy} on:click={remove}>{confirmDelete ? 'Wirklich löschen?' : 'Löschen'}</button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={close}>{canEdit ? 'Abbrechen' : 'Schliessen'}</button>
    {#if canEdit}
      <button class="btn btn-primary" type="button" disabled={!canSave || busy} on:click={save}>Speichern</button>
    {/if}
  </svelte:fragment>
</Modal>

<style>
  .rsvp {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 10px 12px;
    border-radius: var(--radius-3);
    background: var(--surface-soft);
  }
  .rsvp-q {
    flex: 1;
    min-width: 120px;
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .until {
    width: 150px;
  }
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .src {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .dot,
  .swatch {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    flex: none;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .row.three {
    grid-template-columns: 1fr 110px 110px;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .opt {
    display: grid;
    grid-template-columns: 24px 1fr;
    gap: 10px;
    align-items: start;
  }
  .opt-icon {
    color: var(--ink-3);
    padding-top: 8px;
    display: flex;
    justify-content: center;
  }
  .opt-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .opt-body.inline {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .ro {
    margin: 0;
    font-size: var(--text-sm);
  }
  .ro.desc {
    white-space: pre-wrap;
  }
  .plain {
    padding: 8px 0;
    font-size: var(--text-sm);
  }
  .select.narrow {
    width: auto;
  }
  .cal-pick {
    max-width: 260px;
  }
  .rem {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .num {
    width: 72px;
  }
  .time {
    width: 100px;
  }
  .add {
    align-self: flex-start;
  }
  .guests {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .guests li {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--text-sm);
  }
  .g-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .g-mail {
    display: block;
  }
  .g-status {
    font-size: var(--text-xs);
    padding: 2px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ink-3) 14%, transparent);
    white-space: nowrap;
  }
  .g-status.yes {
    background: color-mix(in srgb, #0b8043 16%, transparent);
    color: #0b8043;
  }
  .g-status.no {
    background: color-mix(in srgb, #d50000 14%, transparent);
    color: #b00020;
  }
  .g-status.maybe {
    background: color-mix(in srgb, #f6bf26 22%, transparent);
  }
  .g-add {
    display: flex;
    gap: 6px;
  }
  .g-add .input {
    flex: 1;
    min-width: 0;
  }
  .g-err {
    margin: 0;
    color: var(--danger, #c0392b);
  }
  .org,
  .none {
    margin: 6px 0 0;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: space-between;
  }
  .danger {
    color: var(--danger, #c0392b);
  }
  @media (max-width: 480px) {
    .row,
    .row.three {
      grid-template-columns: 1fr;
    }
  }
</style>
