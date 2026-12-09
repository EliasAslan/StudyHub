<script>
  /**
   * Reminders & Alerts inbox drawer (desktop slide-over panel, native bottom
   * Sheet in Phone Mode). Includes an inline natural-language composer with
   * quick-time presets, Active/Done tabs, 1-tap Done/Snooze actions, a live
   * "Bubble testen" trigger, and quiet notification preferences.
   */
  import { onDestroy, tick } from 'svelte';
  import Icon from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import {
    appState,
    activeReminders,
    createReminder,
    completeReminder,
    reopenReminder,
    snoozeReminder,
    deleteReminder,
    updateSettings,
  } from '../stores/app.js';
  import {
    allActiveAlerts,
    resolveAlertDone,
    snoozeAlert,
    triggerTestAlert,
  } from '../stores/alerts.js';
  import {
    CATEGORY_META,
    parseReminderInput,
    quickTimePresets,
    formatReminderWhen,
    formatClockTime,
    nextReminderDue,
  } from '../data/reminders.js';
  import { todayKey } from '../data/dates.js';
  import { mobileMode } from '../stores/mobile.js';
  import { toast } from '../stores/toast.js';

  export let open = false;
  export let onClose = () => {};

  let tab = 'active'; // 'active' | 'done'
  let titleInput = '';
  let noteInput = '';
  let category = 'personal';
  let categoryTouched = false;
  let customDate = todayKey();
  let customTime = defaultTimeStr();
  let timeTouched = false;
  let repeat = 'none';
  let inputEl;
  let panelEl;
  let wasOpen = false;
  let browserPermission =
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported';

  function defaultTimeStr() {
    const d = new Date(Date.now() + 30 * 60_000);
    d.setSeconds(0, 0);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function resetComposer() {
    titleInput = '';
    noteInput = '';
    category = 'personal';
    categoryTouched = false;
    customDate = todayKey();
    customTime = defaultTimeStr();
    timeTouched = false;
    repeat = 'none';
  }

  $: if (open && !wasOpen) {
    wasOpen = true;
    presets = quickTimePresets(new Date());
    if (!$mobileMode) {
      tick().then(() => inputEl?.focus?.());
    }
  }
  $: if (!open && wasOpen) {
    wasOpen = false;
  }

  let presets = quickTimePresets(new Date());

  $: parsed = parseReminderInput(titleInput, new Date());
  $: effectiveCategory = categoryTouched ? category : parsed.category;
  $: previewWhen = (() => {
    if (!titleInput.trim()) return '';
    if (!timeTouched && parsed.explicitTime && parsed.dueAt) return formatReminderWhen(parsed.dueAt);
    const ts = combineDateAndTime(customDate, customTime);
    return ts ? formatReminderWhen(ts) : '';
  })();

  $: dueAlerts = ($allActiveAlerts || []).filter((a) => !a.isTest);
  $: upcomingReminders = ($activeReminders || []).filter(
    (r) => !dueAlerts.some((a) => a.reminderId === r.id),
  );
  $: completedReminders = [...($appState.reminders || [])]
    .filter((r) => r.done)
    .sort((a, b) => (b.completedAt || b.updatedAt || 0) - (a.completedAt || a.updatedAt || 0))
    .slice(0, 25);

  $: settings = $appState.settings || {};

  function combineDateAndTime(dateStr, timeStr) {
    if (!dateStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    const [hh, mm] = (timeStr || '09:00').split(':').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d, Number.isFinite(hh) ? hh : 9, Number.isFinite(mm) ? mm : 0, 0, 0).getTime();
  }

  function applyPreset(preset) {
    const d = new Date(preset.dueAt);
    customDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    customTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    timeTouched = true;
  }

  function selectCategory(cat) {
    category = cat;
    categoryTouched = true;
  }

  function submitReminder() {
    const raw = titleInput.trim();
    if (!raw) return;
    const dueAt =
      !timeTouched && parsed.explicitTime && parsed.dueAt
        ? parsed.dueAt
        : combineDateAndTime(customDate, customTime) || Date.now() + 30 * 60_000;
    const cleanTitle = parsed.title || raw;
    createReminder({
      title: cleanTitle,
      note: noteInput.trim(),
      dueAt,
      category: effectiveCategory,
      repeat,
    });
    toast(`Erinnerung für ${formatReminderWhen(dueAt)} gespeichert`);
    resetComposer();
    presets = quickTimePresets(new Date());
  }

  function togglePref(key) {
    updateSettings({ [key]: settings[key] === false ? true : false });
  }

  async function requestBrowserPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      browserPermission = await window.Notification.requestPermission();
      if (browserPermission === 'granted') {
        toast('Browser-Benachrichtigungen aktiviert');
      }
    } catch {
      /* ignore */
    }
  }

  function onTestBubble() {
    if ($mobileMode) onClose();
    triggerTestAlert();
  }

  function onKeydown(event) {
    if (!open || $mobileMode) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  }

  function completeItem(r) {
    completeReminder(r.id);
    if (r.repeat === 'none') {
      toast('Erinnerung erledigt', {
        action: { label: 'Rückgängig', fn: () => reopenReminder(r.id) },
      });
    } else {
      toast('Nächster Termin geplant');
    }
  }

  function snoozeItem(r, mins) {
    snoozeReminder(r.id, mins);
    toast(`Schlummert bis ${formatClockTime(Date.now() + mins * 60_000)}`);
  }

  onDestroy(() => {
    wasOpen = false;
  });
</script>

<svelte:window on:keydown={onKeydown} />

{#snippet drawerContent()}
  <div class="drawer-inner" class:phone={$mobileMode}>
    <header class="drawer-head">
      <div class="head-copy">
        <h2>Erinnerungen</h2>
        <span class="head-meta">
          {#if dueAlerts.length > 0}
            {dueAlerts.length} aktuell · {upcomingReminders.length} geplant
          {:else if upcomingReminders.length > 0}
            {upcomingReminders.length} geplant
          {:else}
            Alles ruhig
          {/if}
        </span>
      </div>
      <div class="head-actions">
        <button class="test-btn" type="button" on:click={onTestBubble}>
          <Icon name="bell" size={14} />
          <span>Bubble testen</span>
        </button>
        {#if !$mobileMode}
          <button class="close-btn" type="button" aria-label="Schliessen" on:click={onClose}>
            <Icon name="x" size={17} />
          </button>
        {/if}
      </div>
    </header>

    <form class="composer" on:submit|preventDefault={submitReminder}>
      <div class="composer-main">
        <input
          bind:this={inputEl}
          bind:value={titleInput}
          class="composer-input"
          type="text"
          placeholder="z. B. Herr Keller anrufen 19:30"
          aria-label="Neue Erinnerung"
          autocomplete="off"
        />
        <input
          bind:value={noteInput}
          class="composer-note"
          type="text"
          placeholder="Notiz (optional), z. B. Show-Technik & Ablauf"
          aria-label="Notiz zur Erinnerung"
        />
      </div>

      {#if titleInput.trim()}
        <p class="parsed-hint" aria-live="polite">
          {CATEGORY_META[effectiveCategory]?.label || 'Privat'} · {previewWhen}
        </p>
      {/if}

      <div class="cat-seg" role="group" aria-label="Kategorie">
        {#each ['call', 'personal', 'study'] as cat (cat)}
          <button
            type="button"
            class="cat-opt"
            class:active={effectiveCategory === cat}
            aria-pressed={effectiveCategory === cat}
            on:click={() => selectCategory(cat)}
          >
            <Icon name={CATEGORY_META[cat].icon} size={13} />
            <span>{CATEGORY_META[cat].label}</span>
          </button>
        {/each}
      </div>

      <div class="preset-row" role="group" aria-label="Schnellzeit wählen">
        {#each presets as preset (preset.id)}
          <button type="button" class="preset-chip" on:click={() => applyPreset(preset)}>
            {preset.label}
          </button>
        {/each}
      </div>

      <div class="datetime-row">
        <input
          type="date"
          class="dt-input"
          bind:value={customDate}
          on:change={() => (timeTouched = true)}
          aria-label="Datum"
        />
        <input
          type="time"
          class="dt-input time"
          bind:value={customTime}
          on:change={() => (timeTouched = true)}
          aria-label="Uhrzeit"
        />
        <select class="dt-select" bind:value={repeat} aria-label="Wiederholen">
          <option value="none">Einmalig</option>
          <option value="daily">Täglich</option>
          <option value="weekly">Wöchentlich</option>
        </select>
      </div>

      <button class="save-btn" type="submit" disabled={!titleInput.trim()}>
        <Icon name="plus" size={16} />
        <span>Erinnerung speichern</span>
      </button>
    </form>

    <div class="tabs" role="tablist" aria-label="Ansicht" style:--tab-idx={tab === 'active' ? 0 : 1}>
      <button
        type="button"
        role="tab"
        class="tab-btn"
        class:active={tab === 'active'}
        aria-selected={tab === 'active'}
        on:click={() => (tab = 'active')}
      >
        Aktiv ({dueAlerts.length + upcomingReminders.length})
      </button>
      <button
        type="button"
        role="tab"
        class="tab-btn"
        class:active={tab === 'done'}
        aria-selected={tab === 'done'}
        on:click={() => (tab = 'done')}
      >
        Erledigt ({completedReminders.length})
      </button>
    </div>

    <div class="list-scroll">
      {#if tab === 'active'}
        {#if dueAlerts.length > 0}
          <section class="section">
            <h3 class="section-label">Jetzt fällig</h3>
            <ul class="items">
              {#each dueAlerts as alert (alert.key)}
                <li class="item due">
                  <span class="item-icon tone-{alert.tone || 'reminder'}" aria-hidden="true">
                    <Icon name={alert.icon || 'bell'} size={15} />
                  </span>
                  <div class="item-copy">
                    <span class="item-kicker">{alert.kicker}</span>
                    <span class="item-title">{alert.title}</span>
                    {#if alert.body}<span class="item-note">{alert.body}</span>{/if}
                  </div>
                  <div class="item-actions">
                    <button
                      type="button"
                      class="act primary"
                      aria-label="Erledigt"
                      title="Erledigt"
                      on:click={() => resolveAlertDone(alert)}
                    >
                      <Icon name="check" size={14} stroke={2.4} />
                    </button>
                    <button
                      type="button"
                      class="act"
                      title="10 Min schlummern"
                      on:click={() => snoozeAlert(alert, 10)}
                    >
                      +10m
                    </button>
                  </div>
                </li>
              {/each}
            </ul>
          </section>
        {/if}

        <section class="section">
          {#if dueAlerts.length > 0}
            <h3 class="section-label">Geplant</h3>
          {/if}
          {#if upcomingReminders.length > 0}
            <ul class="items">
              {#each upcomingReminders as r (r.id)}
                {@const due = nextReminderDue(r)}
                {@const meta = CATEGORY_META[r.category] || CATEGORY_META.personal}
                <li class="item">
                  <span class="item-icon tone-{r.category === 'call' ? 'call' : 'reminder'}" aria-hidden="true">
                    <Icon name={meta.icon} size={15} />
                  </span>
                  <div class="item-copy">
                    <span class="item-kicker">
                      {meta.label} · {formatReminderWhen(due)}{r.repeat !== 'none' ? ` · ${r.repeat === 'daily' ? 'Täglich' : 'Wöchentlich'}` : ''}
                    </span>
                    <span class="item-title">{r.title}</span>
                    {#if r.note}<span class="item-note">{r.note}</span>{/if}
                  </div>
                  <div class="item-actions">
                    <button
                      type="button"
                      class="act"
                      aria-label="Als erledigt markieren"
                      title="Erledigt"
                      on:click={() => completeItem(r)}
                    >
                      <Icon name="check" size={14} />
                    </button>
                    <button
                      type="button"
                      class="act"
                      title="30 Min später"
                      on:click={() => snoozeItem(r, 30)}
                    >
                      +30m
                    </button>
                    <button
                      type="button"
                      class="act danger"
                      aria-label="Löschen"
                      title="Löschen"
                      on:click={() => deleteReminder(r.id)}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                </li>
              {/each}
            </ul>
          {:else if dueAlerts.length === 0}
            <div class="empty">
              <p class="empty-title">Keine aktiven Erinnerungen</p>
              <p class="empty-sub">Erfasse oben z. B. einen Rückruf oder eine kurze Aufgabe mit Uhrzeit.</p>
            </div>
          {/if}
        </section>
      {:else}
        {#if completedReminders.length > 0}
          <ul class="items">
            {#each completedReminders as r (r.id)}
              <li class="item done-item">
                <span class="item-icon muted-icon" aria-hidden="true">
                  <Icon name="check" size={14} />
                </span>
                <div class="item-copy">
                  <span class="item-title">{r.title}</span>
                  {#if r.note}<span class="item-note">{r.note}</span>{/if}
                </div>
                <div class="item-actions">
                  <button type="button" class="act" on:click={() => reopenReminder(r.id)}>
                    Öffnen
                  </button>
                  <button
                    type="button"
                    class="act danger"
                    aria-label="Löschen"
                    on:click={() => deleteReminder(r.id)}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </li>
            {/each}
          </ul>
        {:else}
          <div class="empty">
            <p class="empty-title">Noch nichts erledigt</p>
            <p class="empty-sub">Abgehakte Erinnerungen erscheinen hier zum schnellen Wiederöffnen.</p>
          </div>
        {/if}
      {/if}

      <details class="prefs">
        <summary class="prefs-summary">
          <Icon name="settings" size={14} />
          <span>Benachrichtigungen</span>
          <span class="prefs-chev" aria-hidden="true"><Icon name="chevronDown" size={13} /></span>
        </summary>
        <div class="prefs-body">
          <label class="pref-row">
            <span>Persönliche Erinnerungen</span>
            <input
              type="checkbox"
              checked={settings.notifyReminders !== false}
              on:change={() => togglePref('notifyReminders')}
            />
          </label>
          <label class="pref-row">
            <span>Lektionen, Lernzeiten & Prüfungen</span>
            <input
              type="checkbox"
              checked={settings.notifySchedule !== false}
              on:change={() => togglePref('notifySchedule')}
            />
          </label>
          <label class="pref-row">
            <span>Fällige Hausaufgaben</span>
            <input
              type="checkbox"
              checked={settings.notifyHomework !== false}
              on:change={() => togglePref('notifyHomework')}
            />
          </label>
          <label class="pref-row">
            <span>Fokus-Timer & Pausen</span>
            <input
              type="checkbox"
              checked={settings.notifyTimer !== false}
              on:change={() => togglePref('notifyTimer')}
            />
          </label>
          <label class="pref-row">
            <span>Dezenter Hinweiston</span>
            <input
              type="checkbox"
              checked={settings.notifySound !== false}
              on:change={() => togglePref('notifySound')}
            />
          </label>
          {#if browserPermission === 'default'}
            <button type="button" class="perm-btn" on:click={requestBrowserPermission}>
              System-Benachrichtigungen für Hintergrund-Tabs erlauben
            </button>
          {/if}
        </div>
      </details>
    </div>
  </div>
{/snippet}

{#if $mobileMode}
  <Sheet {open} label="Erinnerungen" on:close={onClose}>
    {@render drawerContent()}
  </Sheet>
{:else if open}
  <div class="desktop-root">
    <button class="scrim" type="button" tabindex="-1" aria-label="Erinnerungen schliessen" on:click={onClose}></button>
    <div
      class="drawer"
      bind:this={panelEl}
      role="dialog"
      aria-modal="true"
      aria-label="Erinnerungen"
    >
      {@render drawerContent()}
    </div>
  </div>
{/if}

<style>
  .desktop-root {
    position: fixed;
    inset: 0;
    z-index: 88;
  }
  .scrim {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: var(--overlay);
    animation: fade-in 160ms ease-out;
  }
  .drawer {
    position: absolute;
    top: 10px;
    right: 10px;
    bottom: 10px;
    display: flex;
    flex-direction: column;
    width: min(420px, calc(100vw - 20px));
    padding: 18px;
    border: 1px solid var(--rule);
    border-radius: 18px;
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-3);
    animation: slide-in 210ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  @keyframes fade-in {
    from { opacity: 0; }
  }
  @keyframes slide-in {
    from {
      opacity: 0;
      transform: translateX(24px);
    }
  }
  .drawer-inner {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
    height: 100%;
  }
  .drawer-inner.phone {
    padding-bottom: 8px;
  }
  .drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex: none;
  }
  .head-copy {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }
  .head-copy h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.125rem;
    font-weight: 650;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .head-meta {
    color: var(--ink-3);
    font-size: 0.78125rem;
    font-variant-numeric: tabular-nums;
  }
  .head-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }
  .test-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 11px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface-2);
    color: var(--ink);
    font: inherit;
    font-size: 0.78125rem;
    font-weight: 600;
    cursor: pointer;
    transition: background var(--motion-quick);
  }
  .test-btn:hover {
    background: var(--chrome-hover);
  }
  .close-btn {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
  }
  .close-btn:hover {
    background: var(--chrome-hover);
    color: var(--ink);
  }

  /* ---- Composer ---- */
  .composer {
    display: flex;
    flex-direction: column;
    gap: 9px;
    flex: none;
    padding: 12px;
    border: 1px solid var(--rule);
    border-radius: 14px;
    background: var(--surface-soft, var(--surface-2));
  }
  .composer-main {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .composer-input,
  .composer-note {
    width: 100%;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    padding: 9px 11px;
    outline: none;
    transition: border-color var(--motion-quick);
  }
  .composer-input {
    font-size: 0.90625rem;
    font-weight: 550;
  }
  .composer-note {
    font-size: 0.8125rem;
    padding: 7px 11px;
  }
  .composer-input:focus,
  .composer-note:focus {
    border-color: var(--accent);
  }
  .parsed-hint {
    margin: -2px 2px 0;
    color: var(--accent-strong);
    font-size: 0.75rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .cat-seg {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    padding: 3px;
    border-radius: 10px;
    background: var(--surface-2);
  }
  .cat-opt {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 32px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: 0.78125rem;
    font-weight: 600;
    cursor: pointer;
  }
  .cat-opt.active {
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
  }
  .preset-row {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .preset-chip {
    min-height: 30px;
    padding: 0 9px;
    border: 1px solid var(--rule);
    border-radius: 9px;
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .preset-chip:hover {
    border-color: var(--accent);
    color: var(--ink);
  }
  .datetime-row {
    display: grid;
    grid-template-columns: 1.05fr 1.05fr 0.9fr;
    gap: 5px;
  }
  .dt-input,
  .dt-select {
    min-width: 0;
    min-height: 34px;
    padding: 0 7px;
    border: 1px solid var(--rule);
    border-radius: 9px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }
  .save-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 40px;
    padding: 0 14px;
    border: 0;
    border-radius: 11px;
    background: var(--accent);
    color: var(--accent-ink);
    font: inherit;
    font-size: 0.84375rem;
    font-weight: 650;
    cursor: pointer;
    transition: opacity var(--motion-quick);
  }
  .save-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .drawer-inner.phone .save-btn {
    min-height: 46px;
  }
  .drawer-inner.phone .preset-chip,
  .drawer-inner.phone .cat-opt,
  .drawer-inner.phone .test-btn {
    min-height: 38px;
  }

  /* ---- Tabs ---- */
  .tabs {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    flex: none;
    padding: 3px;
    border-radius: 11px;
    background: var(--surface-2);
  }
  .tabs::before {
    content: '';
    position: absolute;
    top: 3px;
    bottom: 3px;
    left: 3px;
    width: calc((100% - 6px) / 2);
    border-radius: 8px;
    background: var(--surface);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.08);
    transform: translateX(calc(var(--tab-idx, 0) * 100%));
    transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .tab-btn {
    position: relative;
    z-index: 1;
    min-height: 34px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .tab-btn.active {
    color: var(--ink);
  }

  /* ---- List ---- */
  .list-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-right: 2px;
  }
  .section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .section-label {
    margin: 0;
    padding: 0 2px;
    color: var(--ink-3);
    font-size: 0.71875rem;
    font-weight: 650;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }
  .items {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 11px;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--surface);
  }
  .item.due {
    border-color: color-mix(in srgb, var(--accent) 42%, var(--rule));
    background: color-mix(in srgb, var(--accent-soft) 45%, var(--surface));
  }
  .item.done-item {
    opacity: 0.78;
  }
  .item-icon {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    flex: none;
    border-radius: 9px;
    background: var(--surface-2);
    color: var(--ink-2);
  }
  .item-icon.tone-call {
    background: color-mix(in srgb, #f59e0b 16%, transparent);
    color: #d97706;
  }
  .item-icon.tone-warn,
  .item-icon.tone-exam {
    background: color-mix(in srgb, #ef4444 15%, transparent);
    color: #dc2626;
  }
  .item-icon.tone-ok,
  .item-icon.tone-timer {
    background: color-mix(in srgb, #22c55e 16%, transparent);
    color: #16a34a;
  }
  .item-icon.tone-accent,
  .item-icon.tone-reminder,
  .item-icon.tone-schedule,
  .item-icon.tone-homework {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .item-copy {
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 1;
    min-width: 0;
  }
  .item-kicker {
    color: var(--ink-3);
    font-size: 0.71875rem;
    font-weight: 550;
    font-variant-numeric: tabular-nums;
  }
  .item-title {
    color: var(--ink);
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.25;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .item.done-item .item-title {
    text-decoration: line-through;
    color: var(--ink-2);
  }
  .item-note {
    color: var(--ink-2);
    font-size: 0.78125rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .item-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }
  .act {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    min-height: 30px;
    padding: 0 7px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    font-size: 0.71875rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .act:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .act.primary {
    border-color: transparent;
    background: var(--accent);
    color: var(--accent-ink);
  }
  .act.danger:hover {
    border-color: color-mix(in srgb, var(--danger) 40%, var(--rule));
    color: var(--danger);
  }
  .empty {
    padding: 26px 14px;
    text-align: center;
  }
  .empty-title {
    margin: 0;
    color: var(--ink);
    font-size: 0.90625rem;
    font-weight: 600;
  }
  .empty-sub {
    margin: 4px 0 0;
    color: var(--ink-3);
    font-size: 0.8125rem;
    line-height: 1.4;
  }

  /* ---- Preferences ---- */
  .prefs {
    margin-top: auto;
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--surface-soft, var(--surface-2));
  }
  .prefs-summary {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    color: var(--ink-2);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
    list-style: none;
  }
  .prefs-summary::-webkit-details-marker {
    display: none;
  }
  .prefs-chev {
    margin-left: auto;
    display: grid;
    place-items: center;
    transition: transform 160ms ease;
  }
  .prefs[open] .prefs-chev {
    transform: rotate(180deg);
  }
  .prefs-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 2px 12px 12px;
  }
  .pref-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 0.8125rem;
    color: var(--ink);
    cursor: pointer;
  }
  .pref-row input {
    width: 17px;
    height: 17px;
    accent-color: var(--accent);
    cursor: pointer;
  }
  .perm-btn {
    margin-top: 4px;
    min-height: 36px;
    padding: 6px 10px;
    border: 1px solid var(--rule);
    border-radius: 9px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 0.78125rem;
    font-weight: 550;
    cursor: pointer;
  }
  @media (prefers-reduced-motion: reduce) {
    .drawer,
    .scrim,
    .tabs::before {
      animation: none;
      transition: none;
    }
  }
</style>
