<script>
  import { createEventDispatcher } from 'svelte';
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import DatePicker from './DatePicker.svelte';
  import {
    appState,
    createNote,
    createHomework,
    updateNote,
    createExam,
    createModule,
    createLink,
    createReminder,
  } from '../stores/app.js';
  import {
    CATEGORY_META,
    parseReminderInput,
    quickTimePresets,
    formatReminderWhen,
  } from '../data/reminders.js';
  import { saveAttachment, formatBytes, validateAttachmentFile } from '../services/attachments.js';
  import { todayKey, isValidDateKey, formatDate } from '../data/dates.js';
  import { parseCapture } from '../data/naturalDate.js';
  import { formatMinutes } from '../data/planning.js';
  import { RECURRENCE_OPTIONS, recurrenceFromValue } from '../data/recurrence.js';
  import { aiReady } from '../stores/ai.js';

  let aiClient = null;
  function loadAiClient() {
    if (!aiClient) aiClient = import('../services/ai/client.js');
    return aiClient;
  }
  import { SYSTEM_PROMPT } from '../data/aiContext.js';
  import AiDraft from './AiDraft.svelte';
  import { toast } from '../stores/toast.js';
  import { requestCapture } from '../stores/ui.js';

  export let open = false;
  export let initialMode = 'note';

  const dispatch = createEventDispatcher();

  let mode = initialMode;
  let title = '';
  let body = '';
  let dueDate = todayKey();
  let examDate = todayKey();
  let recurrence = 'none';
  let code = '';
  let url = '';
  let moduleId = '';
  let file = null;
  let previewUrl = '';
  let error = '';
  let saving = false;
  let wasOpen = false;
  let aiBusy = false;
  let aiDraftOpen = false;
  let aiDraftText = '';
  let aiDraftError = '';
  let aiParsed = null;
  // Words in the title like "morgen", "M294", "45min", "!" (homework, exam).
  let dateTouched = false;
  let reminderNote = '';
  let reminderDate = todayKey();
  let reminderTime = defaultReminderTime();
  let reminderTimeTouched = false;
  let reminderCategory = 'personal';
  let reminderCategoryTouched = false;
  let reminderRepeat = 'none';
  let reminderPresets = quickTimePresets(new Date());

  function defaultReminderTime() {
    const d = new Date(Date.now() + 30 * 60_000);
    d.setSeconds(0, 0);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function combineReminderDateTime(dStr, tStr) {
    if (!dStr) return null;
    const [y, m, d] = dStr.split('-').map(Number);
    const [hh, mm] = (tStr || '09:00').split(':').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d, Number.isFinite(hh) ? hh : 9, Number.isFinite(mm) ? mm : 0, 0, 0).getTime();
  }

  function applyReminderPreset(preset) {
    const d = new Date(preset.dueAt);
    reminderDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    reminderTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    reminderTimeTouched = true;
  }

  $: parsedReminder = mode === 'reminder' ? parseReminderInput(title, new Date()) : null;
  $: effectiveReminderCategory = reminderCategoryTouched
    ? reminderCategory
    : parsedReminder?.category || 'personal';
  $: reminderPreview = (() => {
    if (mode !== 'reminder' || !title.trim()) return '';
    const ts =
      !reminderTimeTouched && parsedReminder?.explicitTime && parsedReminder?.dueAt
        ? parsedReminder.dueAt
        : combineReminderDateTime(reminderDate, reminderTime) || Date.now() + 30 * 60_000;
    const cat = CATEGORY_META[effectiveReminderCategory]?.label || 'Privat';
    return ts ? `${cat} · ${formatReminderWhen(ts)}` : cat;
  })();

  $: words = mode === 'homework' || mode === 'exam' ? parseCapture(title, $appState) : null;
  $: wordHints = words ? hintsFor(words) : [];

  function hintsFor(w) {
    const out = [];
    if (w.dueDate && !dateTouched) out.push(`${mode === 'exam' ? 'Am' : 'Fällig'} ${formatDate(w.dueDate, 'short')}`);
    if (w.moduleId && !moduleId) {
      const m = ($appState.modules || []).find((x) => x.id === w.moduleId);
      if (m) out.push(m.code || m.title);
    }
    if (w.estimateMinutes && mode === 'homework') out.push(`≈ ${formatMinutes(w.estimateMinutes)}`);
    if (w.important && mode === 'homework') out.push('Wichtig');
    return out;
  }

  $: if (open && !wasOpen) {
    wasOpen = true;
    reset();
    mode = initialMode;
  }
  $: if (!open && wasOpen) {
    wasOpen = false;
  }

  function reset() {
    title = '';
    body = '';
    dueDate = todayKey();
    examDate = todayKey();
    recurrence = 'none';
    dateTouched = false;
    reminderNote = '';
    reminderDate = todayKey();
    reminderTime = defaultReminderTime();
    reminderTimeTouched = false;
    reminderCategory = 'personal';
    reminderCategoryTouched = false;
    reminderRepeat = 'none';
    reminderPresets = quickTimePresets(new Date());
    code = '';
    url = '';
    moduleId = '';
    clearFile();
    error = '';
    saving = false;
    aiBusy = false;
    aiDraftOpen = false;
    aiDraftText = '';
    aiDraftError = '';
    aiParsed = null;
  }

  function clearFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = '';
    file = null;
  }

  function onFile(event) {
    const chosen = event.target.files?.[0];
    if (!chosen) return;
    const problem = validateAttachmentFile(chosen);
    if (problem) {
      error = problem;
      return;
    }
    error = '';
    clearFile();
    file = chosen;
    if (chosen.type.startsWith('image/')) previewUrl = URL.createObjectURL(chosen);
  }

  function close() {
    dispatch('close');
  }

  function normaliseUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  }

  async function save() {
    error = '';
    if (mode === 'homework') {
      if (!title.trim()) {
        error = 'Titel fehlt.';
        return;
      }
      const w = words || {};
      createHomework({
        title: w.title || title,
        dueDate: !dateTouched && w.dueDate ? w.dueDate : dueDate,
        moduleId: moduleId || w.moduleId || null,
        recurrence: recurrenceFromValue(recurrence),
        important: !!w.important,
        estimateMinutes: w.estimateMinutes || null,
      });
      toast('Hausaufgabe erfasst');
      close();
      return;
    }

    if (mode === 'exam') {
      if (!title.trim()) {
        error = 'Titel fehlt.';
        return;
      }
      const w = words || {};
      createExam({
        title: w.title || title,
        date: (!dateTouched && w.dueDate) || examDate || todayKey(),
        moduleId: moduleId || w.moduleId || null,
      });
      toast('Prüfung erfasst');
      close();
      return;
    }

    if (mode === 'reminder') {
      if (!title.trim()) {
        error = 'Titel fehlt.';
        return;
      }
      const p = parsedReminder || parseReminderInput(title, new Date());
      const dueAt =
        !reminderTimeTouched && p.explicitTime && p.dueAt
          ? p.dueAt
          : combineReminderDateTime(reminderDate, reminderTime) || Date.now() + 30 * 60_000;
      createReminder({
        title: p.title || title.trim(),
        note: reminderNote.trim(),
        dueAt,
        category: effectiveReminderCategory,
        repeat: reminderRepeat,
      });
      toast(`Erinnerung für ${formatReminderWhen(dueAt)} erfasst`);
      close();
      return;
    }

    if (mode === 'module') {
      if (!title.trim()) {
        error = 'Titel fehlt.';
        return;
      }
      createModule({ title, code: code || title });
      toast('Modul erstellt');
      close();
      return;
    }

    if (mode === 'link') {
      const nextUrl = normaliseUrl(url);
      if (!title.trim()) {
        error = 'Bezeichnung fehlt.';
        return;
      }
      if (!nextUrl || !/^https?:\/\/[^\s.]+\.[^\s]+/i.test(nextUrl)) {
        error = 'Bitte eine gültige URL angeben.';
        return;
      }
      createLink({ label: title, url: nextUrl, kind: 'custom', moduleId: moduleId || null });
      toast('Link erfasst');
      close();
      return;
    }

    if (!title.trim() && !body.trim() && !file) {
      error = 'Notiz ist leer.';
      return;
    }

    saving = true;
    try {
      const note = createNote({
        title: title.trim() || (file ? file.name : 'Notiz'),
        body,
        moduleId: moduleId || null,
        type: 'note',
      });
      if (file) {
        const meta = await saveAttachment(file, { ownerId: note.id });
        updateNote(note.id, { attachments: [meta] });
      }
      toast('Notiz gespeichert');
      close();
    } catch (e) {
      error = e.message || 'Speichern fehlgeschlagen.';
    } finally {
      saving = false;
    }
  }

  function buildStructurePrompt() {
    const moduleList = modules
      .map((m) => `${m.id} = ${m.code ? `${m.code} · ` : ''}${m.title}`)
      .join('\n');
    return [
      'Forme den folgenden Text in ein JSON-Objekt um.',
      'Antworte ausschließlich mit JSON, ohne Codeblock und ohne Erklärung.',
      'Schema: {"kind":"note"|"homework","title":string,"body":string,"dueDate":"YYYY-MM-DD"|null,"moduleId":string|null,"type":"note"|"mistake"|"question"|"summary"}',
      `Heutiges Datum: ${todayKey()}`,
      moduleList ? `Bekannte Module:\n${moduleList}` : 'Keine Module vorhanden.',
      '',
      `Text: ${body || title}`,
    ].join('\n');
  }

  function parseStructure(raw) {
    let text = String(raw || '').trim();
    text = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    let data;
    try {
      data = JSON.parse(text.slice(start, end + 1));
    } catch {
      return null;
    }
    if (!data || typeof data !== 'object') return null;
    return {
      kind: data.kind === 'homework' ? 'homework' : 'note',
      title: typeof data.title === 'string' ? data.title.trim() : '',
      body: typeof data.body === 'string' ? data.body : '',
      dueDate: isValidDateKey(data.dueDate) ? data.dueDate : null,
      moduleId: modules.some((m) => m.id === data.moduleId) ? data.moduleId : null,
      type: ['note', 'mistake', 'question', 'summary'].includes(data.type) ? data.type : 'note',
    };
  }

  async function structure() {
    if (aiBusy) return;
    aiBusy = true;
    aiDraftError = '';
    aiDraftText = '';
    aiParsed = null;
    let client;
    try {
      client = await loadAiClient();
    } catch {
      aiBusy = false;
      aiDraftOpen = true;
      aiDraftError = 'Das KI-Modul konnte nicht geladen werden.';
      return;
    }
    const result = await client.aiChat({
      json: true,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildStructurePrompt() },
      ],
    });
    aiBusy = false;
    if (result.error) {
      aiDraftOpen = true;
      aiDraftError = client.describeAiError(result.error);
      return;
    }
    const parsed = parseStructure(result.text);
    if (!parsed) {
      aiDraftOpen = true;
      aiDraftError = 'Die Antwort war kein gültiges JSON. Der Text bleibt unverändert.';
      return;
    }
    aiParsed = parsed;
    const mod = modules.find((m) => m.id === parsed.moduleId);
    aiDraftText = [
      `Art: ${parsed.kind === 'homework' ? 'Hausaufgabe' : 'Notiz'}`,
      `Titel: ${parsed.title || '—'}`,
      `Fällig: ${parsed.dueDate || '—'}`,
      `Modul: ${mod ? [mod.code, mod.title].filter(Boolean).join(' · ') : '—'}`,
      '',
      'Text:',
      parsed.body || '—',
    ].join('\n');
    aiDraftOpen = true;
  }

  function applyStructure() {
    if (!aiParsed) return;
    mode = aiParsed.kind;
    title = aiParsed.title || aiParsed.body || title;
    body = aiParsed.body || body;
    if (aiParsed.dueDate) dueDate = aiParsed.dueDate;
    if (aiParsed.moduleId) moduleId = aiParsed.moduleId;
    aiDraftOpen = false;
    aiParsed = null;
    toast('Entwurf übernommen');
  }

  $: modules = $appState.modules || [];
  $: primaryModes = ['note', 'photo', 'homework'];
  function onModesKeydown(event) {
    const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]')];
    const index = tabs.findIndex((t) => t === document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      const next = tabs[(index + 1) % tabs.length];
      next?.focus();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev = tabs[(index - 1 + tabs.length) % tabs.length];
      prev?.focus();
    }
  }

  $: modalTitle =
    mode === 'reminder'
      ? 'Neue Erinnerung'
      : mode === 'exam'
        ? 'Neue Prüfung'
        : mode === 'module'
          ? 'Neues Modul'
          : mode === 'link'
            ? 'Neuer Link'
            : 'Erfassen';
</script>

<Modal {open} title={modalTitle} on:close={close}>
  {#if primaryModes.includes(mode)}
    <div class="modes" role="tablist" aria-label="Was erfassen?" tabindex="-1" on:keydown={onModesKeydown}>
      {#each primaryModes as m (m)}
        <button
          class="mode"
          class:active={mode === m}
          type="button"
          role="tab"
          id="capture-tab-{m}"
          aria-selected={mode === m}
          aria-controls="capture-panel"
          tabindex={mode === m ? 0 : -1}
          on:click={() => {
            if (m === 'homework') {
              close();
              requestCapture('homework');
            } else {
              mode = m;
            }
          }}
        >
          <Icon name={m === 'photo' ? 'photo' : m === 'homework' ? 'homework' : 'notes'} /> {m === 'homework' ? 'Hausaufgabe' : m === 'note' ? 'Notiz' : 'Foto'}
        </button>
      {/each}
    </div>
  {/if}

  <div
    class="modes-panel"
    id={primaryModes.includes(mode) ? 'capture-panel' : undefined}
    role={primaryModes.includes(mode) ? 'tabpanel' : undefined}
    aria-labelledby={primaryModes.includes(mode) ? `capture-tab-${mode}` : undefined}
  >
    <div class="stack">
    {#if mode === 'homework'}
      <label class="field">
        <span>Titel</span>
        <input class="input" bind:value={title} data-autofocus placeholder="z. B. M294 Auftrag 4 morgen 45min" aria-describedby="capture-words" on:keydown={(e) => e.key === 'Enter' && save()} />
      </label>
      <p class="words" id="capture-words" aria-live="polite">
        {#if wordHints.length}Erkannt: {wordHints.join(' · ')}{:else}Tipp: «morgen», «fr», «in 3 Tagen», ein Modulkürzel, «45min» oder «!» im Titel werden übernommen.{/if}
      </p>
      <label class="field">
        <span>Fällig</span>
        <DatePicker bind:value={dueDate} on:change={() => (dateTouched = true)} />
      </label>
      <label class="field">
        <span>Wiederholen</span>
        <select class="select" bind:value={recurrence}>
          {#each RECURRENCE_OPTIONS as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </label>
    {:else if mode === 'exam'}
      <label class="field">
        <span>Titel</span>
        <input class="input" bind:value={title} data-autofocus placeholder="z. B. M294 Prüfung am 12.12." aria-describedby="capture-words" on:keydown={(e) => e.key === 'Enter' && save()} />
      </label>
      {#if wordHints.length}<p class="words" id="capture-words" aria-live="polite">Erkannt: {wordHints.join(' · ')}</p>{/if}
      <label class="field">
        <span>Datum</span>
        <DatePicker bind:value={examDate} on:change={() => (dateTouched = true)} />
      </label>
    {:else if mode === 'reminder'}
      <label class="field">
        <span>Woran erinnern?</span>
        <input
          class="input"
          bind:value={title}
          data-autofocus
          placeholder="z. B. Herr Keller anrufen 19:30"
          aria-describedby="reminder-words"
          on:keydown={(e) => e.key === 'Enter' && save()}
        />
      </label>
      <p class="words" id="reminder-words" aria-live="polite">
        {#if reminderPreview}Erkannt: {reminderPreview}{:else}Tipp: «19:30», «in 20 min», «heute abend» oder «morgen früh» werden direkt erkannt.{/if}
      </p>
      <label class="field">
        <span>Notiz (optional)</span>
        <input class="input" bind:value={reminderNote} placeholder="z. B. Show-Technik & Ablauf" on:keydown={(e) => e.key === 'Enter' && save()} />
      </label>
      <div class="field">
        <span>Kategorie</span>
        <div class="cat-seg" role="group" aria-label="Kategorie">
          {#each ['call', 'personal', 'study'] as cat (cat)}
            <button
              type="button"
              class="cat-opt"
              class:active={effectiveReminderCategory === cat}
              aria-pressed={effectiveReminderCategory === cat}
              on:click={() => { reminderCategory = cat; reminderCategoryTouched = true; }}
            >
              <Icon name={CATEGORY_META[cat].icon} size={14} />
              <span>{CATEGORY_META[cat].label}</span>
            </button>
          {/each}
        </div>
      </div>
      <div class="field">
        <span>Schnellzeit</span>
        <div class="preset-row" role="group" aria-label="Schnellzeit">
          {#each reminderPresets as preset (preset.id)}
            <button type="button" class="preset-chip" on:click={() => applyReminderPreset(preset)}>
              {preset.label}
            </button>
          {/each}
        </div>
      </div>
      <div class="reminder-dt">
        <label class="field">
          <span>Datum</span>
          <input class="input" type="date" bind:value={reminderDate} on:change={() => (reminderTimeTouched = true)} />
        </label>
        <label class="field">
          <span>Zeit</span>
          <input class="input" type="time" bind:value={reminderTime} on:change={() => (reminderTimeTouched = true)} />
        </label>
      </div>
      <label class="field">
        <span>Wiederholen</span>
        <select class="select" bind:value={reminderRepeat}>
          <option value="none">Einmalig</option>
          <option value="daily">Täglich</option>
          <option value="weekly">Wöchentlich</option>
        </select>
      </label>
    {:else if mode === 'module'}
      <label class="field">
        <span>Titel</span>
        <input class="input" bind:value={title} data-autofocus placeholder="z. B. Datenbanken" on:keydown={(e) => e.key === 'Enter' && save()} />
      </label>
      <label class="field">
        <span>Kürzel</span>
        <input class="input" bind:value={code} placeholder="z. B. M294" on:keydown={(e) => e.key === 'Enter' && save()} />
      </label>
    {:else if mode === 'link'}
      <label class="field">
        <span>Bezeichnung</span>
        <input class="input" bind:value={title} data-autofocus placeholder="z. B. Teams M294" on:keydown={(e) => e.key === 'Enter' && save()} />
      </label>
      <label class="field">
        <span>URL</span>
        <input class="input" bind:value={url} placeholder="https://…" inputmode="url" on:keydown={(e) => e.key === 'Enter' && save()} />
      </label>
    {:else}
      <label class="field">
        <span>Titel (optional)</span>
        <input class="input" bind:value={title} data-autofocus placeholder="Kurz und klar" />
      </label>
      <label class="field">
        <span>Text</span>
        <textarea class="textarea" bind:value={body} rows="5" placeholder="Was möchtest du festhalten?"></textarea>
      </label>
      <div class="field">
        <span>{mode === 'photo' ? 'Foto' : 'Foto oder PDF (optional)'}</span>
        <div class="file-row">
          <label class="btn file-btn">
            <Icon name="photo" />
            {file ? 'Anderes Bild' : 'Bild wählen'}
            <input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" capture="environment" on:change={onFile} />
          </label>
          {#if mode !== 'photo'}
            <label class="btn file-btn">
              <Icon name="file" /> PDF
              <input class="sr-only" type="file" accept="application/pdf" on:change={onFile} />
            </label>
          {/if}
          {#if file}
            <span class="muted file-meta">{file.name} · {formatBytes(file.size)}</span>
            <button class="btn btn-ghost btn-sm" type="button" on:click={clearFile} aria-label="Datei entfernen">✕</button>
          {/if}
        </div>
        {#if previewUrl}
          <img class="preview" src={previewUrl} alt="Vorschau" />
        {/if}
      </div>
    {/if}

    {#if $aiReady && (mode === 'note' || mode === 'homework')}
      <div class="ai-row">
        <button class="btn btn-sm btn-ghost" type="button" on:click={structure} disabled={aiBusy}>
          <Icon name="sparkle" size={14} /> {aiBusy ? 'Strukturiere…' : 'Strukturieren'}
        </button>
        <span class="muted small">Füllt Titel, Text, Datum und Modul aus.</span>
      </div>
    {/if}

    {#if mode !== 'module' && mode !== 'reminder'}
      <label class="field">
        <span>Modul (optional)</span>
        <select class="select" bind:value={moduleId}>
          <option value="">Kein Modul</option>
          {#each modules as m (m.id)}
            <option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>
          {/each}
        </select>
      </label>
    {/if}

    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}
    </div>
  </div>

  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={close}>Abbrechen</button>
    <button class="btn btn-primary" type="button" on:click={save} disabled={saving}>
      {saving ? 'Speichern…' : 'Speichern'}
    </button>
  </svelte:fragment>
</Modal>

<AiDraft
  open={aiDraftOpen}
  title="Strukturieren"
  text={aiDraftText}
  busy={aiBusy}
  error={aiDraftError}
  applyLabel="Übernehmen"
  on:close={() => (aiDraftOpen = false)}
  on:apply={applyStructure}
  on:retry={structure}
/>

<style>
  .words {
    margin: -6px 0 0;
    font-size: var(--text-xs);
    color: var(--ink-3);
  }
  .modes {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-2);
    margin-bottom: var(--space-5);
  }
  .mode {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    min-height: 44px;
    padding: var(--space-2);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
    color: var(--ink-2);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .mode.active {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent-strong);
  }
  .file-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .ai-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .file-btn {
    cursor: pointer;
  }
  .file-meta {
    font-size: var(--text-xs);
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
  .preview {
    margin-top: var(--space-2);
    max-height: 180px;
    border-radius: var(--radius-2);
    border: 1px solid var(--rule);
    object-fit: cover;
  }
  .error {
    color: var(--danger);
    font-size: var(--text-sm);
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
    gap: 6px;
    min-height: 36px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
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
    gap: 6px;
  }
  .preset-chip {
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--rule);
    border-radius: 9px;
    background: var(--surface);
    color: var(--ink-2);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .preset-chip:hover {
    border-color: var(--accent);
    color: var(--ink);
  }
  .reminder-dt {
    display: grid;
    grid-template-columns: 1.2fr 0.8fr;
    gap: var(--space-3);
  }
</style>
