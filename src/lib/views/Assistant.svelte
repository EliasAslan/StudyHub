<script>
  import { onMount, tick } from 'svelte';
  import { appState } from '../stores/app.js';
  import { aiSettings, aiReady, activeProvider } from '../stores/ai.js';
  import { chats, composer, currentChat, deleteAllChats, deleteChat, openChat, startChat } from '../stores/assistantChats.js';
  import { lastNonAssistantRoute } from '../stores/ui.js';
  import { route, navigate, replacePath } from '../router.js';
  import { adoptSavedKeys, describeAiError, getConnection, knownToolSupport, rememberToolSupport } from '../services/ai/client.js';
  import { answerConfirm, ask, canUndo, contextFor, reset, retry, run, stop, undoMessage } from '../services/ai/session.js';
  import { loadModels, modelLists } from '../services/ai/models.js';
  import { createStateReader } from '../services/ai/assistantState.js';
  import { calendarBusy } from '../services/calendarSync/index.js';
  import { listContextRefs, parseMentions, resolveDeepLinkRef } from '../data/aiContext.js';
  import { formatDate, dateKey } from '../data/dates.js';
  import AiActionCard from '../components/AiActionCard.svelte';
  import AiModelPicker from '../components/AiModelPicker.svelte';
  import ContextTray from '../components/ContextTray.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon from '../components/Icon.svelte';
  import MarkdownBody from '../components/MarkdownBody.svelte';

  const reader = createStateReader();
  let end = null;
  let textarea = null;
  let showContext = false;
  let mentionOpen = false;
  let mentionQuery = '';
  let mentionIndex = 0;
  let historyOpen = false;
  let confirmClear = false;

  $: messages = $currentChat.messages;
  $: streaming = $run.streaming;
  $: earlier = $chats.list.filter((c) => c.messages.length);
  $: provider = activeProvider($aiSettings);
  // Re-evaluated after each check: false = answer-only model.
  $: connection = (provider && $modelLists[provider.connectionId]) || { status: 'idle', error: null };
  $: toolsKnown = connection.status === 'ok' && !$aiSettings.auto ? knownToolSupport(provider.connectionId, provider.model) : null;

  $: parsedInput = parseMentions($composer.input);
  $: refs = [...new Set([...$composer.pinnedRefs, ...parsedInput.refs])];
  $: context = contextFor(refs, readState($appState, $calendarBusy));

  $: connectionErrorText = connection.status === 'error' ? describeAiError(connection.error, $aiSettings) : '';
  $: suggestions = buildSuggestions($lastNonAssistantRoute);
  $: mentionItems = mentionOpen
    ? listContextRefs($appState, $route)
        .filter((item) => {
          const query = fold(mentionQuery);
          return !query || fold(item.token.slice(1)).includes(query) || fold(item.label).includes(query);
        })
        .slice(0, 8)
    : [];
  $: if (mentionIndex >= mentionItems.length) mentionIndex = 0;
  $: if ($route.name === 'assistant') applyDeepLink($route.query?.ref, $route.query?.prompt);

  onMount(() => {
    if ($aiReady) {
      adoptSavedKeys();
      focusComposer();
      tick().then(() => {
        autoGrow();
        if (messages.length) scrollToEnd();
      });
    }
  });

  // Follow the conversation: a new message, a longer answer, a question to confirm.
  let seen = '';
  $: last = messages[messages.length - 1];
  $: follow(`${$currentChat.id}|${messages.length}|${last?.text?.length || 0}|${last?.status || ''}|${$run.errorText}`);

  function follow(key) {
    const changed = seen && key !== seen;
    seen = key;
    if (changed) tick().then(scrollToEnd);
  }

  let scrollQueued = false;
  function scrollToEnd() {
    if (!end || scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      end?.scrollIntoView({ block: 'end' });
    });
  }

  function readState() {
    return reader.now();
  }

  function focusComposer() {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(pointer: fine)').matches) {
      tick().then(() => textarea?.focus());
    }
  }

  /** Composer grows with content, capped at 180px (then scrolls). */
  function autoGrow() {
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
  }

  function fold(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/ä/g, 'a')
      .replace(/ö/g, 'o')
      .replace(/ü/g, 'u')
      .replace(/ß/g, 'ss');
  }

  function buildSuggestions(lastRoute) {
    switch (lastRoute?.name) {
      case 'exams':
        return [
          { label: 'Welche Prüfung braucht als Nächstes Vorbereitung?', value: '@prüfungen Welche Prüfung braucht als Nächstes Vorbereitung?' },
          { label: 'Was ist diese Woche wichtig?', value: '@hub Was ist diese Woche wichtig?' },
        ];
      case 'homework':
        return [
          { label: 'Was ist zuerst dran?', value: '@hausaufgaben Was ist zuerst dran?' },
          { label: 'Was steht heute an?', value: '@heute Was steht heute an?' },
        ];
      case 'notes':
      case 'note':
        return [
          { label: 'Welche Notiz sollte ich wiederholen?', value: '@notizen Welche Notiz sollte ich wiederholen?' },
          { label: 'Fasse diese Seite zusammen.', value: '@seite Fasse diese Seite zusammen.' },
        ];
      case 'module':
      case 'modules':
        return [
          { label: 'Was ist in diesem Modul offen?', value: '@seite Was ist in diesem Modul offen?' },
          { label: 'Welche Module brauchen Aufmerksamkeit?', value: '@module Welche Module brauchen Aufmerksamkeit?' },
        ];
      default:
        return [
          { label: 'Plane Lernblöcke für meine nächsten Fristen.', value: 'Schau dir meine nächsten Fristen an und plane passende Lernblöcke in den freien Tagen davor.' },
          { label: 'Was steht heute an?', value: '@heute Was steht heute an?' },
          { label: 'Was ist diese Woche wichtig?', value: '@hub Was ist diese Woche wichtig?' },
        ];
    }
  }

  function applyDeepLink(raw, customPrompt) {
    if (!raw) return;
    const mapped = resolveDeepLinkRef(raw);
    if (!mapped) return;
    const prompts = {
      heute: 'Was steht heute an?',
      hausaufgaben: 'Was ist zuerst dran? Gib mir eine ruhige Reihenfolge.',
      notizen: 'Fasse meine wichtigsten Notizen in wenigen Sätzen zusammen.',
      prüfungen: 'Welche Prüfung braucht als Nächstes Vorbereitung?',
      hub: 'Was ist diese Woche wichtig?',
      module: 'Welche Module brauchen Aufmerksamkeit?',
      kalender: 'Welche Fristen kommen auf mich zu?',
      fokus: 'Worauf sollte ich mich jetzt fokussieren?',
    };
    let fallback = prompts[mapped] || '';
    if (!fallback && mapped.startsWith('notiz/')) fallback = 'Fasse diese Notiz in 5 Punkten zusammen.';
    if (!fallback && (mapped.startsWith('modul/') || mapped.startsWith('code:'))) {
      fallback = 'Gib mir einen kurzen Überblick über dieses Modul.';
    }
    if (!fallback && mapped.startsWith('prüfung/')) fallback = 'Was sollte ich für diese Prüfung zuerst wiederholen?';
    const nextInput = customPrompt || fallback;
    // Assignments inside the route reactive statement are not flushed until the
    // next interaction, so apply them after the current flush completes.
    queueMicrotask(() => {
      // A question about something else starts its own conversation. The link is
      // used up, so coming back later finds that conversation again.
      if (messages.length) newChat();
      composer.set({ input: nextInput, pinnedRefs: [mapped] });
      showContext = false;
      replacePath('/assistant');
      tick().then(autoGrow);
    });
  }

  // Another connection or model was picked: check it, a fresh answer is reused.
  let checked = '';
  $: if ($aiReady && provider && checked !== `${provider.connectionId}|${provider.model}`) {
    checked = `${provider.connectionId}|${provider.model}`;
    refreshConnection();
  }

  async function refreshConnection(force = false) {
    const { protocol, connectionId, model } = provider;
    // Known before the state is drawn: whether this model can act.
    if (protocol === 'ollama' && knownToolSupport(connectionId, model) === null) {
      try {
        const { adapter } = await getConnection();
        const tools = await adapter.modelTools(model);
        if (typeof tools === 'boolean') rememberToolSupport(connectionId, model, tools);
      } catch {
        // Unknown: the first request finds out.
      }
    }
    await loadModels(connectionId, { force });
  }

  function updateMention() {
    const position = textarea?.selectionStart ?? $composer.input.length;
    const before = $composer.input.slice(0, position);
    const match = /(?:^|\s)@([^\s@]*)$/.exec(before);
    if (!match) {
      mentionOpen = false;
      mentionQuery = '';
      return;
    }
    mentionQuery = match[1];
    mentionOpen = true;
    mentionIndex = 0;
  }

  function insertMention(item) {
    if (!item) return;
    const position = textarea?.selectionStart ?? $composer.input.length;
    const before = $composer.input.slice(0, position);
    const after = $composer.input.slice(position);
    const replaced = before.replace(/@[^\s@]*$/, `${item.token} `);
    let next = replaced + after;
    // When the user only picked a mention, give them a ready-to-send question.
    if (!parseMentions(next).cleanText) {
      next = `${item.token} Erzähl mir mehr dazu.`;
    }
    $composer.input = next;
    mentionOpen = false;
    tick().then(() => {
      textarea?.focus();
      const caret = $composer.input.length;
      textarea?.setSelectionRange(caret, caret);
    });
  }

  function onKeydown(event) {
    if (mentionOpen && mentionItems.length) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        mentionIndex = (mentionIndex + 1) % mentionItems.length;
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        mentionIndex = (mentionIndex - 1 + mentionItems.length) % mentionItems.length;
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        insertMention(mentionItems[mentionIndex]);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        mentionOpen = false;
        return;
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  }

  function send() {
    if (!ask($composer.input, $composer.pinnedRefs)) return;
    $composer.input = '';
    mentionOpen = false;
    historyOpen = false;
    tick().then(autoGrow);
  }

  function newChat() {
    reset();
    startChat();
    showContext = false;
    historyOpen = false;
    tick().then(autoGrow);
  }

  function showChat(id) {
    if (id !== $currentChat.id) {
      reset();
      openChat(id);
    }
    historyOpen = false;
    tick().then(scrollToEnd);
  }

  function removeChat(id) {
    if (id === $currentChat.id) reset();
    deleteChat(id);
  }

  function clearChats() {
    if (!confirmClear) {
      confirmClear = true;
      return;
    }
    reset();
    deleteAllChats();
    confirmClear = false;
    historyOpen = false;
  }

  function dayOf(ms) {
    return formatDate(dateKey(new Date(ms)), 'short');
  }
</script>

<div class="page">
  <header class="page-head">
    <div>
      <h1>Assistent</h1>
    </div>
    {#if $aiReady}
      <div class="head-meta">
        {#if earlier.length}
          <button
            class="btn btn-sm btn-ghost"
            type="button"
            aria-expanded={historyOpen}
            aria-controls="chat-history"
            on:click={() => {
              historyOpen = !historyOpen;
              confirmClear = false;
            }}>Verlauf</button
          >
        {/if}
        <button class="btn btn-sm btn-ghost" type="button" on:click={newChat}>Neu</button>
      </div>
    {/if}
  </header>

  {#if !$aiReady}
    <EmptyState
      title="Der KI-Assistent ist aus."
      text="Er bleibt verborgen, bis du ihn in den Einstellungen aktivierst. Es wird nichts gesendet."
      actionLabel="In Einstellungen aktivieren"
      action={() => navigate('/settings/ai')}
    />
  {:else}
    <div class="status-line">
      <span class="status-dot" class:ok={connection.status === 'ok'} class:error={connection.status === 'error'} aria-hidden="true"></span>
      <span class="status-label">
        {!provider
          ? 'Noch kein KI-Zugang eingerichtet'
          : connection.status === 'checking'
          ? 'prüfe Verbindung…'
          : connection.status === 'ok'
            ? `${provider.label} verbunden${$aiSettings.auto ? `, ${$aiSettings.connections.length} Zugänge im Wechsel` : ''}`
            : connection.status === 'error'
              ? `${provider.label} nicht erreichbar`
              : 'Verbindung nicht geprüft'}
      </span>
      {#if !provider}
        <button class="quiet" type="button" on:click={() => navigate('/settings/ai')}>Zugang hinzufügen</button>
      {/if}
      {#if connection.status === 'error'}
        <span class="muted small">{connectionErrorText}</span>
        <button class="quiet" type="button" on:click={() => refreshConnection(true)}>Erneut prüfen</button>
      {/if}
      {#if toolsKnown === false}
        <span class="muted small">Nur Fragen: dieses Modell kann keine Einträge ändern.</span>
      {/if}
    </div>

    {#if historyOpen}
      <section class="history" id="chat-history" aria-label="Frühere Chats">
        <ul>
          {#each earlier as chat (chat.id)}
            <li class:current={chat.id === $currentChat.id}>
              <button class="history-open" type="button" aria-current={chat.id === $currentChat.id ? 'true' : undefined} on:click={() => showChat(chat.id)}>
                <span class="history-title">{chat.title || 'Ohne Titel'}</span>
                <span class="history-date">{dayOf(chat.updatedAt)}</span>
              </button>
              <button class="history-delete" type="button" aria-label={`Chat «${chat.title || 'Ohne Titel'}» löschen`} on:click={() => removeChat(chat.id)}>
                <Icon name="trash" size={14} />
              </button>
            </li>
          {/each}
        </ul>
        <div class="history-foot">
          <span class="muted small">Nur auf diesem Gerät gespeichert.</span>
          <button class="quiet" type="button" on:click={clearChats}>{confirmClear ? 'Wirklich alle löschen?' : 'Alle löschen'}</button>
        </div>
      </section>
    {/if}

    <section class="chat" aria-label="Unterhaltung" aria-live="polite">
      {#if !messages.length}
        <div class="empty">
          <p>
            Frag zu deinen Daten oder lass etwas eintragen, verschieben oder planen. Tippe <kbd>@</kbd> für eine Seite,
            ein Modul oder eine Notiz.
          </p>
          <div class="suggestions">
            {#each suggestions as suggestion (suggestion.value)}
              <button
                class="chip"
                type="button"
                on:click={() => {
                  $composer.input = suggestion.value;
                  textarea?.focus();
                  tick().then(autoGrow);
                }}
              >
                {suggestion.label}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      {#each messages as message, index (message.id || index)}
        <div class="msg {message.role}">
          {#if message.role === 'user'}
            <p class="bubble">{message.text}</p>
            {#if message.refs?.length}
              <div class="msg-refs">
                {#each message.refs as ref (ref)}<span class="ref">{ref}</span>{/each}
              </div>
            {/if}
          {:else if message.role === 'activity'}
            <p class="activity" class:pending={message.pending}>
              {#if message.reads.length}Gelesen: {message.reads.join(', ')}{/if}{#if message.pending}{message.reads.length ? ' · ' : ''}arbeitet…{/if}
            </p>
          {:else if message.role === 'actions'}
            <AiActionCard
              status={message.status}
              actions={message.actions}
              results={message.results}
              canUndo={canUndo(message)}
              on:confirm={() => answerConfirm(true)}
              on:decline={() => answerConfirm(false)}
              on:undo={() => undoMessage($currentChat.id, message.id)}
            />
          {:else if message.role === 'note'}
            <p class="activity">{message.text}</p>
          {:else}
            <div class="bubble assistant">
              {#if message.text}<MarkdownBody body={message.text} />{:else if message.pending}<span class="muted">…</span>{/if}
            </div>
            {#if message.by && message.text}<span class="by">{message.by}</span>{/if}
            {#if message.aborted}<span class="muted small">Abgebrochen.</span>{/if}
          {/if}
        </div>
      {/each}

      {#if $run.errorText && $run.chatId === $currentChat.id}
        <div class="error-line" role="alert">
          <p>{$run.errorText}</p>
          {#if $run.canRetry}<button class="btn btn-sm" type="button" on:click={retry}>Erneut versuchen</button>{/if}
        </div>
      {/if}
    </section>

    <div class="composer-wrap">
      <ContextTray result={context} bind:open={showContext} />

      <div class="composer">
        {#if mentionOpen && mentionItems.length}
          <ul class="mention-menu" id="mention-list" role="listbox" aria-label="Kontext wählen">
            {#each mentionItems as item, index (item.ref)}
              <li>
                <button
                  id={`mention-${index}`}
                  class="mention-item"
                  class:active={index === mentionIndex}
                  type="button"
                  role="option"
                  aria-selected={index === mentionIndex}
                  on:mousedown|preventDefault={() => insertMention(item)}
                >
                  <span class="mention-token mono">{item.token}</span>
                  <span class="mention-label">{item.label}</span>
                  <span class="mention-group">{item.group}</span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}

        <textarea
          bind:this={textarea}
          bind:value={$composer.input}
          class="input composer-input"
          rows="2"
          placeholder="Fragen oder eintragen lassen… @ für Kontext"
          aria-label="Frage an den Assistenten"
          aria-autocomplete="list"
          aria-controls={mentionOpen ? 'mention-list' : undefined}
          on:input={(e) => { updateMention(); autoGrow(); }}
          on:click={autoGrow}
          on:keydown={onKeydown}
        ></textarea>

        <div class="composer-foot">
          <AiModelPicker />
          <span class="muted small keys">Enter senden · Shift+Enter neue Zeile</span>
          {#if streaming}
            <button class="btn btn-sm" type="button" on:click={stop}>
              <Icon name="stop" size={14} /> Stopp
            </button>
          {:else}
            <button class="btn btn-primary btn-sm" type="button" on:click={send} disabled={!$composer.input.trim()}>
              <Icon name="send" size={14} /> Senden
            </button>
          {/if}
        </div>
      </div>
    </div>
    <div class="end" bind:this={end} aria-hidden="true"></div>
  {/if}
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    width: 100%;
    max-width: 820px;
    margin-inline: auto;
    min-height: calc(100dvh - 150px);
  }
  .page-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-4);
  }
  .head-meta {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .status-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-xs);
    color: var(--ink-2);
  }
  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ink-3);
  }
  .status-dot.ok {
    background: var(--ok);
  }
  .status-dot.error {
    background: var(--warn);
  }
  .status-label {
    font-weight: 600;
  }
  .quiet {
    border: 0;
    background: transparent;
    color: var(--accent-strong);
    font-size: var(--text-xs);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .history {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
  }
  .history ul {
    max-height: 300px;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }
  .history li {
    display: flex;
    align-items: center;
    border-radius: var(--radius-1);
  }
  .history li:hover,
  .history li.current {
    background: var(--surface-2);
  }
  .history-open {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: var(--space-3);
    min-width: 0;
    min-height: 36px;
    padding: var(--space-2);
    border: 0;
    background: transparent;
    color: var(--ink);
    font-size: var(--text-sm);
    text-align: left;
  }
  .history-title {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .history-date {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .history-delete {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    min-height: 36px;
    border: 0;
    background: transparent;
    color: var(--ink-3);
  }
  .history-delete:hover {
    color: var(--warn);
  }
  .history-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: 0 var(--space-2);
  }
  .chat {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-3);
    min-height: 200px;
    padding: var(--space-2) 0;
  }
  .empty {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-5) var(--space-4);
    border: 1px dashed var(--rule-strong);
    border-radius: var(--radius-2);
    color: var(--ink-2);
    font-size: var(--text-sm);
  }
  kbd {
    padding: 1px 5px;
    border: 1px solid var(--rule-strong);
    border-radius: 4px;
    background: var(--surface-2);
    font-family: var(--font-mono);
    font-size: 10px;
  }
  .suggestions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .chip {
    max-width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
    color: var(--ink-2);
    font-size: var(--text-xs);
    text-align: left;
  }
  .chip:hover {
    border-color: var(--accent);
    color: var(--accent-strong);
  }
  .msg {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    max-width: 100%;
  }
  .msg.user {
    align-items: flex-end;
  }
  .bubble {
    max-width: 90%;
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-2);
    background: var(--surface);
    border: 1px solid var(--rule);
    color: var(--ink);
    font-size: var(--text-sm);
    line-height: 1.6;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .msg.user .bubble {
    background: var(--accent-soft);
    border-color: transparent;
    color: var(--accent-strong);
  }
  .bubble.assistant {
    align-self: flex-start;
    white-space: normal;
  }
  .bubble.assistant :global(.md) {
    gap: var(--space-2);
    line-height: 1.6;
  }
  .msg-refs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .ref {
    padding: 1px 7px;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--ink-3);
    font-family: var(--font-mono);
    font-size: 10px;
  }
  .by {
    color: var(--ink-3);
    font-size: var(--text-xs);
    overflow-wrap: anywhere;
  }
  .activity {
    margin: 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .activity.pending {
    color: var(--ink-2);
  }
  .error-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-2);
    background: var(--surface-2);
    color: var(--ink-2);
    font-size: var(--text-xs);
  }
  .error-line p {
    flex: 1;
    margin: 0;
  }
  .composer-wrap {
    position: sticky;
    bottom: calc(var(--tabbar-h) + 8px + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-top: var(--space-2);
    background: var(--bg);
  }
  :global(:root[data-phone]) .composer-wrap {
    bottom: calc(82px + env(safe-area-inset-bottom, 0px));
  }
  .composer {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2);
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
  }
  .composer-input {
    min-height: 56px;
    max-height: 180px;
    overflow-y: auto;
    resize: vertical;
    border: 0;
    background: transparent;
  }
  .composer-input:focus {
    outline: none;
  }
  .composer-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .keys {
    margin-left: auto;
  }
  .mention-menu {
    position: absolute;
    inset: auto 0 100% 0;
    z-index: 5;
    max-height: 260px;
    margin: 0 0 var(--space-1);
    padding: var(--space-1);
    overflow: auto;
    list-style: none;
    border: 1px solid var(--rule);
    border-radius: var(--radius-2);
    background: var(--surface);
    box-shadow: var(--shadow-3);
  }
  .mention-item {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    width: 100%;
    min-height: 34px;
    padding: var(--space-1) var(--space-2);
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink);
    font-size: var(--text-xs);
    text-align: left;
  }
  .mention-item.active {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .mention-token {
    flex: none;
    font-size: 10px;
    color: var(--ink-2);
  }
  .mention-label {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mention-group {
    flex: none;
    font-size: 10px;
    color: var(--ink-3);
  }
  @media (min-width: 900px) {
    .composer-wrap {
      bottom: 0;
    }
  }
  @media (pointer: coarse) {
    .keys {
      display: none;
    }
    .history-open,
    .history-delete {
      min-height: 48px;
    }
    .history-delete {
      width: 48px;
    }
    .quiet,
    .mention-item {
      min-height: 48px;
    }
  }
</style>
