/**
 * One question to the assistant, from sending to the answer. It runs outside
 * the page: leaving the assistant neither stops it nor loses anything, and a
 * change waiting for the user's OK is still waiting when they come back.
 */

import { get, writable } from 'svelte/store';
import { aiSettings } from '../../stores/ai.js';
import { CHATS_KEY, adoptStoredChats, chats, currentChat, updateMessages } from '../../stores/assistantChats.js';
import { toast } from '../../stores/toast.js';
import { route, navigate } from '../../router.js';
import { APP_TOOLS, actionVerb, agentSystemPrompt } from '../../data/aiTools.js';
import { SYSTEM_PROMPT, buildContextBlock, parseMentions, resolveContext } from '../../data/aiContext.js';
import { getPomodoro } from '../pomodoroEngine.js';
import { lastNonAssistantRoute } from '../../stores/ui.js';
import { runAgent, cleanReply } from './agent.js';
import { createStateReader } from './assistantState.js';
import { executeAppActions, runAppTool, undoAppResults } from './appActions.js';
import { aiChat, answeringProviders, chatOver, describeAiError, knownToolSupport, rememberToolSupport } from './client.js';

const HISTORY_MESSAGES = 16;

const READ_LABELS = {
  get_overview: 'Überblick',
  list_items: 'Liste',
  get_item: 'Eintrag',
  search: 'Suche',
  get_agenda: 'Kalender',
  control_focus: 'Fokus-Timer',
  manage_app: 'App',
  open_page: 'Seite',
};
const TYPE_LABELS = {
  homework: 'Hausaufgaben',
  exam: 'Prüfungen',
  note: 'Notizen',
  module: 'Module',
  lesson: 'Stundenplan',
  session: 'Lernblöcke',
  link: 'Links',
  topic: 'Themen',
  checklist: 'Checkliste',
  free_day: 'Freie Tage',
  program: 'Programme',
  event: 'Kalendertermine',
  timetable: 'Stundenplan-Zeiträume',
  settings: 'Einstellungen',
};

/** What runs now: {chatId, streaming, errorText, canRetry, waiting}. */
const idle = { chatId: null, streaming: false, errorText: '', canRetry: false, waiting: false };
export const run = writable({ ...idle });

let controller = null;
let lastRequest = null;
let pendingConfirm = null; // {chatId, id, resolve}
let seq = 0;

const newId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;
const onAssistantPage = () => get(route).name === 'assistant';

function push(chatId, message) {
  const id = newId();
  updateMessages(chatId, (list) => [...list, { ...message, id }]);
  return id;
}

function patch(chatId, id, change) {
  updateMessages(chatId, (list) => list.map((m) => (m.id === id ? { ...m, ...(typeof change === 'function' ? change(m) : change) } : m)));
}

function drop(chatId, id) {
  updateMessages(chatId, (list) => list.filter((m) => m.id !== id));
}

/* ------------------------------------------------------------------ */
/* What the model gets                                                 */
/* ------------------------------------------------------------------ */

const OUTCOME = { declined: 'vom Nutzer abgelehnt', undone: 'ausgeführt, vom Nutzer rückgängig gemacht', expired: 'nicht ausgeführt', unknown: 'unterbrochen, Ergebnis unbekannt' };

/** One batch of changes in words, so "verschieb ihn doch auf Freitag" has an id to work with. */
function actionsAsText(message) {
  const lines = message.actions.map((action, i) => {
    const result = message.results?.[i];
    const id = result?.id || action.id;
    const outcome = OUTCOME[message.status] || (result?.ok ? 'ausgeführt' : `fehlgeschlagen${result?.error ? `: ${result.error}` : ''}`);
    return `${actionVerb(action)} „${action.title}“ (type ${action.type}${id ? `, id ${id}` : ''}): ${outcome}`;
  });
  return `[Änderungen in diesem Schritt: ${lines.join('; ')}]`;
}

/** The conversation so far as neutral messages. Exported for tests. */
export function historyOf(messages) {
  const out = [];
  let changes = [];
  for (const m of messages) {
    if (m.role === 'actions') changes.push(actionsAsText(m));
    else if (m.role === 'user') {
      if (changes.length) out.push({ role: 'assistant', content: changes.splice(0).join('\n') });
      out.push({ role: 'user', content: parseMentions(m.text).cleanText || m.text });
    } else if (m.role === 'assistant' && (m.text || changes.length)) {
      out.push({ role: 'assistant', content: [...changes.splice(0), m.text].filter(Boolean).join('\n') });
    }
  }
  if (changes.length) out.push({ role: 'assistant', content: changes.join('\n') });
  const recent = out.slice(-HISTORY_MESSAGES);
  // Some providers refuse a conversation that starts with an answer.
  while (recent.length && recent[0].role !== 'user') recent.shift();
  return recent;
}

/** The @ references as text. Calendar events are part of the state the reader gives. */
export function contextFor(refs, state) {
  return resolveContext(state, get(route), refs, {
    now: new Date(),
    lastRoute: get(lastNonAssistantRoute),
    pomodoro: getPomodoro(),
  });
}

function userContent(request, context) {
  return context.sections.length ? `${buildContextBlock(context)}\n\n${request.question}` : request.question;
}

function readLabel(tool, args) {
  if ((tool === 'list_items' || tool === 'get_item') && TYPE_LABELS[args?.type]) return TYPE_LABELS[args.type];
  if (tool === 'read_file') return args?.name ? `Datei „${args.name}“` : 'Datei';
  if (tool === 'search' && args?.query) return `Suche „${args.query}“`;
  return READ_LABELS[tool] || tool;
}

/* ------------------------------------------------------------------ */
/* Running                                                             */
/* ------------------------------------------------------------------ */

/** Ask a question in the open conversation. */
export function ask(text, pinnedRefs = []) {
  const question = String(text || '').trim();
  if (!question || get(run).streaming) return false;
  const chat = get(currentChat);
  const parsed = parseMentions(question);
  const refs = [...new Set([...pinnedRefs, ...parsed.refs])];
  lastRequest = { chatId: chat.id, question: parsed.cleanText || question, refs, history: historyOf(chat.messages) };
  push(chat.id, { role: 'user', text: question, refs });
  void execute(lastRequest);
  return true;
}

export function retry() {
  if (lastRequest && !get(run).streaming) void execute(lastRequest);
}

export function stop() {
  controller?.abort();
  answerConfirm(false);
}

/** Before another conversation is shown: stop, and forget the error of the old one. */
export function reset() {
  stop();
  lastRequest = null;
  run.set({ ...idle });
}

export function answerConfirm(approved) {
  if (!pendingConfirm) return;
  const { chatId, id, resolve } = pendingConfirm;
  pendingConfirm = null;
  run.update((r) => ({ ...r, waiting: false }));
  patch(chatId, id, { status: approved ? 'running' : 'declined' });
  resolve(approved);
}

/** Undo functions cannot be stored, so they live here until the page reloads. */
const undoable = new Map(); // message id -> results

export function canUndo(message) {
  const results = undoable.get(message?.id);
  return message?.status === 'applied' && !!results?.some((r) => r.ok) && results.every((r) => !r.ok || r.undo);
}

export async function undoMessage(chatId, id) {
  const results = undoable.get(id);
  if (!results) return;
  undoable.delete(id);
  patch(chatId, id, { status: 'undoing' });
  const failed = await undoAppResults(results);
  patch(chatId, id, { status: failed ? 'undo-failed' : 'undone' });
  toast(failed ? 'Nicht alles liess sich rückgängig machen.' : 'Rückgängig gemacht');
}

async function execute(request) {
  const { chatId } = request;
  const mine = new AbortController();
  controller = mine;
  run.set({ ...idle, chatId, streaming: true });
  const providers = answeringProviders();
  const capable = providers.filter((p) => knownToolSupport(p.connectionId, p.model) !== false);
  let error = null;
  try {
    if (providers.length && !capable.length) await plainChat(request, mine.signal);
    else await agentChat(request, capable, mine.signal);
  } catch (e) {
    error = e;
  }
  // Another conversation was opened meanwhile: it owns the state now.
  if (controller !== mine) return;
  controller = null;
  if (get(run).chatId !== chatId) return;
  const failed = error && error.code !== 'aborted' && !mine.signal.aborted;
  run.set({ ...idle, chatId, errorText: failed ? describeAiError(error) : '', canRetry: !!failed });
  if (!onAssistantPage() && !mine.signal.aborted) {
    toast(failed ? 'Der Assistent konnte nicht antworten.' : 'Der Assistent hat geantwortet.', { action: { label: 'Ansehen', fn: () => navigate('/assistant') } });
  }
}

const SWITCH_REASON = {
  quota: 'Kontingent aufgebraucht',
  'rate-limit': 'zu viele Anfragen',
  server: 'überlastet',
  auth: 'Schlüssel abgelehnt',
  'no-key': 'Schlüssel fehlt',
  model: 'Modell nicht verfügbar',
  'tools-unsupported': 'kann keine Aktionen ausführen',
};

const answeredBy = (provider) => (provider ? `${provider.label} · ${provider.model}` : '');

function switchNote(chatId) {
  return (from, to, error) =>
    push(chatId, { role: 'note', text: `${from.label}: ${SWITCH_REASON[error.code] || 'nicht erreichbar'}. Weiter mit ${to.label}.` });
}

function waitNote(chatId) {
  let told = false;
  return (provider) => {
    if (!told) push(chatId, { role: 'note', text: `${provider.label} ist ausgelastet, neuer Versuch…` });
    told = true;
  };
}

/** Tool mode: the assistant reads and changes real Study Hub data. */
async function agentChat(request, providers, signal) {
  const { chatId } = request;
  const activity = push(chatId, { role: 'activity', reads: [], pending: true });
  const reader = createStateReader();
  const note = (label) => patch(chatId, activity, (m) => (m.reads.includes(label) ? {} : { reads: [...m.reads, label] }));
  let waitingId = null;
  const over = chatOver(providers, { signal, onSwitch: switchNote(chatId), onWait: waitNote(chatId) });
  try {
    // @kalender and @hub show events too, so they need them fresh.
    const state = await reader.forCall(request.refs.length ? 'get_overview' : '');
    const result = await runAgent({
      tools: APP_TOOLS,
      signal,
      chat: (conversation, tools, options) => over.chat({ messages: conversation, tools, ...options }),
      messages: [
        { role: 'system', content: agentSystemPrompt(new Date(), state.app) },
        ...request.history,
        { role: 'user', content: userContent(request, contextFor(request.refs, state)) },
      ],
      getState: (name, args) => reader.forCall(name, args),
      runApp: runAppTool,
      execute: async (actions, current) => {
        const results = await executeAppActions(actions, current);
        if (actions.some((a) => a.type === 'event')) reader.changed();
        return results;
      },
      confirmAll: get(aiSettings).confirmAll,
      confirm: (actions) =>
        new Promise((resolve) => {
          waitingId = push(chatId, { role: 'actions', status: 'pending', actions, results: [] });
          pendingConfirm = { chatId, id: waitingId, resolve };
          run.update((r) => ({ ...r, waiting: true }));
          if (!onAssistantPage()) toast('Der Assistent braucht dein OK.', { action: { label: 'Ansehen', fn: () => navigate('/assistant') } });
        }),
      onEvent: (event) => {
        if (event.type === 'read' || (event.type === 'app' && event.ok)) note(readLabel(event.tool, event.args));
        if (event.type === 'applied') {
          const actions = event.results.map((r) => r.action);
          const results = event.results.map((r) => ({ ok: r.ok, id: r.id, error: r.error }));
          const shown = { status: 'applied', results };
          let id = waitingId;
          if (event.confirmed && id) patch(chatId, id, shown);
          else id = push(chatId, { role: 'actions', actions, ...shown });
          waitingId = null;
          undoable.set(id, event.results);
          // The card asks canUndo() when it is drawn, so draw it once more.
          patch(chatId, id, {});
        }
      },
    });
    rememberToolSupport(over.provider.connectionId, over.provider.model, true);
    patch(chatId, activity, { pending: false });
    if (result.aborted) push(chatId, { role: 'assistant', text: '', aborted: true });
    else push(chatId, { role: 'assistant', text: result.text || (result.changed ? 'Erledigt.' : 'Keine Antwort erhalten.'), by: answeredBy(over.provider) });
  } catch (error) {
    if (error?.code === 'tools-unsupported') {
      drop(chatId, activity);
      push(chatId, { role: 'note', text: describeAiError(error) });
      await plainChat(request, signal);
      return;
    }
    patch(chatId, activity, { pending: false });
    if (error?.code === 'aborted' || signal.aborted) push(chatId, { role: 'assistant', text: '', aborted: true });
    throw error;
  }
}

/** Answer-only mode for models without tool calling: context in, text out. */
async function plainChat(request, signal) {
  const { chatId } = request;
  const id = push(chatId, { role: 'assistant', text: '', pending: true });
  const state = await createStateReader().forCall('get_overview');
  // Such a model cannot look anything up, so it gets the overview unasked.
  const refs = request.refs.length ? request.refs : ['hub', 'kalender'];
  const result = await aiChat({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      ...request.history,
      { role: 'user', content: userContent(request, contextFor(refs, state)) },
    ],
    signal,
    onSwitch: switchNote(chatId),
    onToken: (delta) => patch(chatId, id, (m) => ({ text: (m.text || '') + delta })),
  });
  if (result.error) {
    drop(chatId, id);
    throw result.error;
  }
  patch(chatId, id, { pending: false, aborted: result.aborted, text: cleanReply(result.text), by: answeredBy(result.provider) });
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === CHATS_KEY && !get(run).streaming) adoptStoredChats(event.newValue);
  });
}

export { chats };
