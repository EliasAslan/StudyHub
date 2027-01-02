<script>
  import { noteFavorites, toggleNoteFavorite } from '../stores/notes.js';
  import LiveEditor from '../components/LiveEditor.svelte';
  import { onDestroy, tick } from 'svelte';
  import { immersive } from '../stores/ui.js';
  import { mobileMode } from '../stores/mobile.js';
  import {
    appState,
    createNote,
    updateNote,
    deleteNote,
    restoreEntity,
    renameNote,
    applyNoteBodies,
  } from '../stores/app.js';
  import { route, navigate, replacePath, notePath, modulePath } from '../router.js';
  import {
    resolveLink,
    splitItemLink,
    joinItemLink,
    itemOf,
    backlinks,
    outgoingLinks,
    unlinkedMentions,
    linkFirstMention,
    norm,
  } from '../data/wikiLinks.js';
  import { setTaskChecked } from '../data/markdown.js';
  import { noteLinkIndex } from '../stores/notes.js';
  import { formatDate, dateKey } from '../data/dates.js';
  import { toast } from '../stores/toast.js';
  import { aiReady } from '../stores/ai.js';
  import { moduleColorMap, moduleColor } from '../data/moduleColors.js';
  import AttachmentList from '../components/AttachmentList.svelte';
  import AiButton from '../components/AiButton.svelte';
  import MarkdownBody from '../components/MarkdownBody.svelte';
  import EmptyState from '../components/EmptyState.svelte';
  import Icon from '../components/Icon.svelte';

  /** Optional: lets the Notes pane drive which note is open. */
  export let noteId = null;
  export let standalone = false;

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

  let loadedId = null;
  let createdId = null;
  let title = '';
  let body = '';
  let type = 'note';
  let moduleId = '';
  let topicId = '';
  /** 'edit' = live preview, 'read' = reading, 'source' = plain Markdown. */
  let mode = 'edit';
  let liveApi = null;
  // Not a $: statement: loadNote() sets mode from inside another reactive block,
  // which would leave a derived value one tick behind.

  /** Put the cursor into the note text, in whichever editor is showing. */
  function focusBody(pos = null) {
    if (mode === 'edit' && liveApi) {
      liveApi.focus();
      if (pos != null) liveApi.setCaret(pos);
    } else if (bodyEl) {
      bodyEl.focus();
      if (pos != null) bodyEl.setSelectionRange(pos, pos);
    }
  }
  function bodyCaret() {
    if (mode === 'edit' && liveApi) return liveApi.getCaret();
    return bodyEl?.selectionStart ?? body.length;
  }
  let dirty = false;
  let titleDirty = false;
  /** No title typed yet: it follows the first line, the field stays empty. */
  let autoTitle = false;
  /** The homework entry or exam this note belongs to: { kind, id } or null. */
  let item = null;
  let saveTimer = null;
  let savedAt = null;

  const TYPE_LABELS = {
    note: 'Notiz',
    mistake: 'Fehler',
    question: 'Frage',
    summary: 'Zusammenfassung',
  };
  function typeLabel(value) {
    return TYPE_LABELS[value] || value;
  }

  /** Everything a wiki link can point at, with its label and icon. */
  const KIND_META = {
    note: { label: 'Notiz', icon: 'notes' },
    module: { label: 'Modul', icon: 'modules' },
    homework: { label: 'Hausaufgabe', icon: 'homework' },
    exam: { label: 'Prüfung', icon: 'exams' },
    link: { label: 'Link', icon: 'links' },
    topic: { label: 'Thema', icon: 'modules' },
  };
  function kindMeta(value) {
    return KIND_META[value] || { label: 'Neu', icon: 'plus' };
  }

  /**
   * Optional starting points. Only offered while the body is empty and
   * only inserted on an explicit click — never on create, never twice.
   */
  const TEMPLATES = [
    {
      key: 'mistake',
      label: 'Fehler',
      hint: 'Was, warum, nächstes Mal',
      body: '## Was ist passiert\n\n\n## Warum ist es passiert\n\n\n## Nächstes Mal\n\n- ',
    },
    {
      key: 'question',
      label: 'Frage',
      hint: 'Frage, Kontext, Antwort',
      body: '## Frage\n\n\n## Kontext\n\n\n## Antwort\n\n',
    },
    {
      key: 'summary',
      label: 'Zusammenfassung',
      hint: 'Kernideen und Details',
      body: '## Kernideen\n\n- \n\n## Details\n\n\n## Offene Fragen\n\n',
    },
  ];

  function applyTemplate(tpl) {
    if (body.trim()) return;
    body = tpl.body;
    if (type === 'note') type = tpl.key;
    const marker = body.indexOf('- ');
    const caret = marker >= 0 ? marker + 2 : Math.max(0, body.indexOf('\n\n') + 2);
    scheduleSave();
    tick().then(() => focusBody(caret));
  }

  /* ---------------------------------------------------------------- */
  /* Load / draft                                                      */
  /* ---------------------------------------------------------------- */

  $: notes = $appState.notes || [];
  $: id = noteId || $route.id || null;
  $: isNewRoute = id === 'new';
  $: note = isNewRoute ? null : notes.find((n) => n.id === id) || null;
  $: modules = $appState.modules || [];
  $: topics = ($appState.topics || []).filter((t) => !moduleId || t.moduleId === moduleId);
  // Neighbours in the same topic (or the same module without a topic), oldest first.
  $: siblings = note
    ? ($appState.notes || [])
        .filter((n) => n.moduleId === note.moduleId && (n.topicId || null) === (note.topicId || null))
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    : [];
  $: siblingIndex = note ? siblings.findIndex((n) => n.id === note.id) : -1;
  $: prevNote = siblingIndex > 0 ? siblings[siblingIndex - 1] : null;
  $: nextNote = siblingIndex >= 0 && siblingIndex < siblings.length - 1 ? siblings[siblingIndex + 1] : null;
  $: noteTopic = note?.topicId ? ($appState.topics || []).find((t) => t.id === note.topicId) : null;
  $: noteModule = moduleId ? modules.find((m) => m.id === moduleId) || null : null;
  $: noteModuleColor = noteModule ? moduleColor(moduleColorMap(modules), noteModule.id) : '';
  $: index = $noteLinkIndex;
  $: outgoing = note ? outgoingLinks($appState, note.id, index) : [];
  $: back = note ? backlinks($appState, note.id) : [];
  $: isFavorite = !!note && Array.isArray($noteFavorites) && $noteFavorites.includes(note.id);
  $: mentions = note ? unlinkedMentions($appState, note.id) : [];
  $: hasConnections = outgoing.length || back.length || mentions.length;

  $: firstLine = fallbackTitle(body);

  $: recent = notes
    .filter((n) => n.id !== note?.id)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, 7);
  $: words = (body.match(/[\p{L}\p{N}]+/gu) || []).length;
  let recentEl;
  let metaEl;
  let moreActionsEl;

  /** Reading turns into writing with a click into the text, at that place. */
  function writeHere(event) {
    if ($mobileMode || !(event.target instanceof Element)) return;
    if (event.target.closest('a, button, input, label') || !window.getSelection()?.isCollapsed) return;
    const sel = window.getSelection();
    const before = sel.focusNode?.nodeType === 3 ? sel.focusNode.data.slice(0, sel.focusOffset).slice(-24) : '';
    const at = before ? body.indexOf(before) : -1;
    openedAt = at >= 0 ? at + before.length : body.length;
    mode = 'edit';
  }
  let openedAt = null;
  // The editor loads on demand, so the caret waits for it.
  function onEditorReady() {
    if (openedAt === null) return;
    const pos = openedAt;
    openedAt = null;
    tick().then(() => focusBody(pos));
  }

  function toggleImmersive() {
    $immersive = !$immersive;
    if ($immersive && mode === 'read') {
      openedAt = body.length;
      mode = 'edit';
    } else if ($immersive) tick().then(() => focusBody());
  }

  let loadedFor = '';
  $: routeFor = $route.query?.for || '';
  $: if (isNewRoute && (loadedId !== 'new' || routeFor !== loadedFor)) resetDraft();
  $: if (!isNewRoute && note && note.id !== loadedId) {
    // Leaving a draft or an edited note: flush pending changes before loading the next one.
    if (loadedId === 'new' && (title.trim() || body.trim())) ensureCreated({ navigate: false });
    else if (loadedId && loadedId !== 'new' && (dirty || titleDirty)) saveNow();
    loadNote(note);
  }

  // Below the two lines above on purpose: they set `item`.
  $: itemEntry = item ? (($appState[item.kind === 'exam' ? 'exams' : 'homework'] || []).find((x) => x.id === item.id) || null) : null;
  $: homeworkChoices = ($appState.homework || []).filter((h) => !h.done || (item?.kind === 'homework' && h.id === item.id));
  $: examChoices = ($appState.exams || [])
    .filter((e) => !e.date || e.date >= dateKey(new Date()) || (item?.kind === 'exam' && e.id === item.id))
    .sort((a, b) => ((a.date || '9') < (b.date || '9') ? -1 : 1));

  function loadNote(n) {
    loadedId = n.id;
    title = n.title;
    ({ text: body, item } = splitItemLink(n.body));
    autoTitle = false;
    type = n.type || 'note';
    moduleId = n.moduleId || '';
    topicId = n.topicId || '';
    dirty = false;
    titleDirty = false;
    savedAt = n.updatedAt || null;
    suggestOpen = false;
    // An existing note opens in reading mode so you can read it first;
    // empty/draft notes stay ready to type in.
    if (body.trim()) mode = 'read';
    else mode = 'edit';
  }

  function resetDraft() {
    loadedId = 'new';
    loadedFor = $route.query?.for || '';
    createdId = null;
    title = '';
    body = '';
    autoTitle = true;
    type = 'note';
    // #/notes/new?for=exam:<id> starts a note that belongs to that exam.
    item = itemOf($route.query?.for);
    const owner = item && ($appState[item.kind === 'exam' ? 'exams' : 'homework'] || []).find((x) => x.id === item.id);
    if (!owner) item = null;
    moduleId = owner?.moduleId || '';
    topicId = '';
    dirty = false;
    titleDirty = false;
    savedAt = null;
    mode = 'edit';
    suggestOpen = false;
    // A blank page: write first, the title is up to you.
    openedAt = 0;
    if (liveApi) onEditorReady();
  }

  function fallbackTitle(text) {
    const line = String(text || '')
      .split('\n')
      .map((l) => l.replace(/^\s*(#{1,3}|[-*]|\d+[.)])\s*/, '').replace(/\*\*|`|\[\[(?:[^\]|]*\|)?|\]\]/g, '').trim())
      .find(Boolean) || '';
    if (line.length <= 80) return line;
    return `${line.slice(0, 80).replace(/\s+\S*$/, '')}…`;
  }

  /** Create the note on first keystroke, then swap /notes/new for its real URL. */
  function ensureCreated({ navigate = true } = {}) {
    if (createdId) return null;
    if (!title.trim() && !body.trim()) return null;
    autoTitle = !title.trim();
    const finalTitle = title.trim() || firstLine || fallbackTitle(body) || 'Notiz';
    const created = createNote({
      title: finalTitle,
      body: fullBody(),
      type,
      moduleId: moduleId || null,
      topicId: topicId || null,
    });
    createdId = created.id;
    loadedId = created.id;
    title = autoTitle ? '' : finalTitle;
    titleDirty = false;
    dirty = false;
    savedAt = created.updatedAt;
    if (navigate) replacePath(notePath(created.id));
    return created;
  }

  /* ---------------------------------------------------------------- */
  /* Saving                                                            */
  /* ---------------------------------------------------------------- */

  /** What is stored: the text and, as its last line, what the note belongs to. */
  function fullBody() {
    return joinItemLink(body, item, itemEntry?.title);
  }

  function setItem(value) {
    item = itemOf(value);
    const owner = item && ($appState[item.kind === 'exam' ? 'exams' : 'homework'] || []).find((x) => x.id === item.id);
    if (owner?.moduleId && !moduleId) moduleId = owner.moduleId;
    if (loadedId !== 'new') scheduleSave();
  }

  function scheduleSave() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 450);
  }

  function save(force = false) {
    if (loadedId === 'new') {
      ensureCreated();
      return;
    }
    if (!note) return;
    if (!dirty && !force) return;
    const auto = autoTitle && !titleDirty ? fallbackTitle(body) || 'Notiz' : '';
    if (auto && auto !== note.title) {
      if (back.length) renameNote(note.id, auto);
      else updateNote(note.id, { title: auto });
    }
    updateNote(note.id, {
      body: fullBody(),
      type,
      moduleId: moduleId || null,
      topicId: topicId || null,
    });
    dirty = false;
    savedAt = Date.now();
  }

  function commitTitle({ silent = false } = {}) {
    if (loadedId === 'new') {
      if (title.trim() || body.trim()) ensureCreated();
      return;
    }
    if (!note) return;
    if (!titleDirty) {
      title = autoTitle ? '' : note.title;
      return;
    }
    const trimmed = title.trim();
    if (!trimmed) {
      // Emptied on purpose: the first line takes over again.
      title = '';
      titleDirty = false;
      autoTitle = true;
      save(true);
      return;
    }
    autoTitle = false;
    if (norm(trimmed) === norm(note.title)) {
      title = note.title;
      titleDirty = false;
      return;
    }
    const targetId = note.id;
    const oldTitle = note.title;
    const result = renameNote(targetId, trimmed);
    title = trimmed;
    titleDirty = false;
    savedAt = Date.now();
    const updated = result?.updatedLinks || [];
    if (!silent && updated.length) {
      const before = updated.map((l) => ({ id: l.id, body: l.before }));
      toast(`${updated.length} ${updated.length === 1 ? 'Verweis' : 'Verweise'} aktualisiert`, {
        action: {
          label: 'Rückgängig',
          fn: () => {
            renameNote(targetId, oldTitle);
            applyNoteBodies(before);
            if (loadedId === targetId) {
              title = oldTitle;
              titleDirty = false;
            }
          },
        },
      });
    }
  }

  function saveNow() {
    clearTimeout(saveTimer);
    commitTitle();
    save(true);
  }

  function enterReadMode() {
    clearTimeout(saveTimer);
    commitTitle();
    save(true);
    mode = 'read';
  }

  function onModuleChange() {
    if (topicId && !topics.some((t) => t.id === topicId)) topicId = '';
    scheduleSave();
  }

  /* ---------------------------------------------------------------- */
  /* Links                                                             */
  /* ---------------------------------------------------------------- */

  function openEntry(entry) {
    if (!entry) return;
    if (entry.kind === 'note') navigate(notePath(entry.id));
    else if (entry.kind === 'module') navigate(modulePath(entry.id));
    else if (entry.kind === 'topic') {
      if (entry.moduleId) navigate(modulePath(entry.moduleId));
      else navigate('/modules');
    } else if (entry.kind === 'homework') navigate(`/homework?id=${encodeURIComponent(entry.id)}`);
    else if (entry.kind === 'exam') navigate(`/exams?id=${encodeURIComponent(entry.id)}`);
    else if (entry.kind === 'link') navigate('/links');
  }

  function openLink(target) {
    const entry = resolveLink($appState, target);
    if (entry) openEntry(entry);
  }

  function createFromLink(target) {
    const value = String(target || '').trim();
    if (!value) return;
    const existing = resolveLink($appState, value);
    if (existing) return openEntry(existing);
    const created = createNote({
      title: value,
      moduleId: note?.moduleId || null,
      topicId: note?.topicId || null,
      type: 'note',
    });
    toast(`Notiz «${value}» erstellt`);
    navigate(notePath(created.id));
  }

  function openConnection(item) {
    if (item.entry) openEntry(item.entry);
    else createFromLink(item.target);
  }

  function openTag(tag) {
    navigate(`/notes?tag=${encodeURIComponent(tag)}`);
  }

  function toggleTask(line, checked) {
    const next = setTaskChecked(body, line, checked);
    if (next === body) return;
    body = next;
    if (note) {
      updateNote(note.id, { body: fullBody() });
      dirty = false;
      savedAt = Date.now();
    }
  }

  function linkMention(source) {
    if (!note) return;
    const before = source.body || '';
    const after = linkFirstMention(before, note.title);
    if (after === before) {
      toast('Kein Treffer zum Verlinken');
      return;
    }
    applyNoteBodies({ [source.id]: after });
    toast('Verweis gesetzt', {
      action: { label: 'Rückgängig', fn: () => applyNoteBodies({ [source.id]: before }) },
    });
  }

  /* ---------------------------------------------------------------- */
  /* [[ autocomplete                                                   */
  /* ---------------------------------------------------------------- */

  let bodyEl = null;
  let titleEl = null;
  let suggestOpen = false;
  let suggestStart = 0;
  let suggestQuery = '';
  let suggestActive = 0;
  let suggestPos = { top: 0, left: 0 };

  $: suggestions = suggestOpen ? buildSuggestions(suggestQuery) : [];

  function buildSuggestions(rawQuery) {
    const q = norm(rawQuery);
    const currentTitle = note ? norm(note.title) : norm(title);
    const items = [];
    const seen = new Set();
    const push = (kind, label, insert, sub) => {
      const key = `${kind}:${norm(label)}`;
      if (!label || seen.has(key)) return;
      seen.add(key);
      items.push({ kind, label, insert: insert || label, sub });
    };

    const matches = (value) => {
      const n = norm(value);
      return n && (!q || n.includes(q));
    };
    const rank = (value) => {
      const n = norm(value);
      if (!q) return 2;
      if (n.startsWith(q)) return 0;
      return 1;
    };

    // Keep a readable mix of kinds: notes first, then the other collections.
    const noteItems = (notes || [])
      .filter((n) => n.title && norm(n.title) !== currentTitle && matches(n.title))
      .sort((a, b) => rank(a.title) - rank(b.title) || (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, q ? 6 : 4);
    for (const n of noteItems) push('note', n.title, n.title, kindMeta('note').label);

    const moduleItems = (modules || [])
      .filter((m) => (m.title || m.code) && (matches(m.title) || matches(m.code)))
      .sort((a, b) => rank(a.title || a.code) - rank(b.title || b.code))
      .slice(0, 3);
    for (const m of moduleItems) push('module', m.title || m.code, m.title || m.code, kindMeta('module').label);

    const homeworkItems = ($appState.homework || [])
      .filter((h) => h.title && matches(h.title))
      .sort((a, b) => rank(a.title) - rank(b.title))
      .slice(0, 2);
    for (const h of homeworkItems) push('homework', h.title, h.title, kindMeta('homework').label);

    const examItems = ($appState.exams || [])
      .filter((e) => e.title && matches(e.title))
      .sort((a, b) => rank(a.title) - rank(b.title))
      .slice(0, 2);
    for (const e of examItems) push('exam', e.title, e.title, kindMeta('exam').label);

    const linkItems = ($appState.links || [])
      .filter((l) => l.label && matches(l.label))
      .sort((a, b) => rank(a.label) - rank(b.label))
      .slice(0, 2);
    for (const l of linkItems) push('link', l.label, l.label, kindMeta('link').label);

    const topicItems = ($appState.topics || [])
      .filter((t) => t.name && matches(t.name))
      .sort((a, b) => rank(a.name) - rank(b.name))
      .slice(0, 2);
    for (const t of topicItems) push('topic', t.name, t.name, kindMeta('topic').label);

    const query = String(rawQuery || '').trim();
    const exact = items.some((i) => norm(i.label) === norm(query));
    if (query && !exact) push('new', `Neu: «${query}»`, query, 'Notiz erstellen');

    return items.slice(0, 10);
  }

  function caretPoint(el, value, position) {
    if (!el) return { x: 0, y: 0 };
    const mirror = document.createElement('div');
    const css = getComputedStyle(el);
    const props = [
      'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
      'textTransform', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
      'boxSizing', 'width',
    ];
    for (const prop of props) mirror.style[prop] = css[prop];
    mirror.style.position = 'absolute';
    mirror.style.visibility = 'hidden';
    mirror.style.top = '0';
    mirror.style.left = '0';
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.overflowWrap = 'break-word';
    mirror.style.height = 'auto';
    mirror.textContent = value.slice(0, position);
    const marker = document.createElement('span');
    marker.textContent = value.slice(position) || '.';
    mirror.appendChild(marker);
    document.body.appendChild(mirror);
    const box = mirror.getBoundingClientRect();
    const point = marker.getBoundingClientRect();
    const x = point.left - box.left + el.clientLeft;
    const y = point.top - box.top + el.clientTop;
    document.body.removeChild(mirror);
    const left = Math.max(0, Math.min(x - el.scrollLeft, Math.max(0, el.clientWidth - 280)));
    const top = y - el.scrollTop + 24;
    return { x: left, y: top };
  }

  function updateSuggestions(event) {
    if (mode !== 'source') return;
    const el = event.target;
    suggestAt(el.value, el.selectionStart ?? el.value.length, () => caretPoint(el, el.value, el.selectionStart ?? el.value.length));
  }

  /** Live editor: same suggestions, placed at the editor's caret. */
  function liveSuggest(caret) {
    if (mode !== 'edit' || !liveApi) return;
    suggestAt(body, caret, () => {
      const c = liveApi.caretCoords();
      const wrap = editorWrapEl?.getBoundingClientRect();
      if (!c || !wrap) return { x: 0, y: 0 };
      return { x: Math.max(0, Math.min(c.left - wrap.left, wrap.width - 280)), y: c.bottom - wrap.top + 6 };
    });
  }
  let editorWrapEl = null;

  function suggestAt(value, caret, pointFn) {
    const before = value.slice(0, caret);
    const open = before.lastIndexOf('[[');
    if (open < 0) {
      suggestOpen = false;
      return;
    }
    const between = before.slice(open + 2);
    if (between.length > 80 || between.includes(']]') || between.includes('\n') || between.includes('[') || between.includes('|')) {
      suggestOpen = false;
      return;
    }
    suggestStart = open;
    suggestQuery = between;
    suggestActive = 0;
    const list = buildSuggestions(between);
    if (!list.length) {
      suggestOpen = false;
      return;
    }
    const point = pointFn();
    suggestPos = { top: point.y, left: point.x };
    suggestOpen = true;
  }

  function insertSuggestion(item) {
    if (!item) return;
    const caret = bodyCaret();
    const next = `${body.slice(0, suggestStart)}[[${item.insert}]]${body.slice(caret)}`;
    const position = suggestStart + item.insert.length + 4;
    body = next;
    suggestOpen = false;
    scheduleSave();
    tick().then(() => focusBody(position));
  }

  function onBodyKeydown(event) {
    if (!suggestOpen) {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        saveNow();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      suggestActive = (suggestActive + 1) % suggestions.length;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      suggestActive = (suggestActive - 1 + suggestions.length) % suggestions.length;
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      insertSuggestion(suggestions[suggestActive]);
    } else if (event.key === 'Escape') {
      // Only dismiss the popover — do not also leave the note via the page handler.
      event.preventDefault();
      event.stopPropagation();
      suggestOpen = false;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Keyboard + lifecycle                                              */
  /* ---------------------------------------------------------------- */

  function onKeydown(event) {
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === 'e') {
      event.preventDefault();
      if (mode !== 'read') {
        enterReadMode();
      } else {
        mode = 'edit';
        tick().then(() => focusBody());
      }
      return;
    }
    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveNow();
      return;
    }
    if (mod && event.shiftKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      toggleImmersive();
      return;
    }
    if (event.key === 'Escape') {
      if (suggestOpen) {
        suggestOpen = false;
        return;
      }
      if ($immersive) {
        event.preventDefault();
        $immersive = false;
        return;
      }
      if (standalone || !noteId) {
        event.preventDefault();
        saveNow();
        navigate('/notes');
      }
    }
  }

  function remove() {
    if (!note) {
      navigate('/notes');
      return;
    }
    const snapshot = { ...note, attachments: [...(note.attachments || [])] };
    const idToRestore = note.id;
    deleteNote(idToRestore);
    navigate('/notes');
    toast('Notiz gelöscht', {
      action: {
        label: 'Rückgängig',
        fn: () => {
          restoreEntity('notes', snapshot);
          navigate(notePath(idToRestore));
        },
      },
    });
  }

  onDestroy(() => {
    $immersive = false;
    clearTimeout(saveTimer);
    if (loadedId === 'new') {
      if (title.trim() || body.trim()) ensureCreated({ navigate: false });
      return;
    }
    commitTitle({ silent: true });
    if (dirty) save();
  });
</script>

<!-- Note shortcuts (Ctrl/Cmd+E toggle, Ctrl/Cmd+S save, Esc) live on the
     window: the page div is a plain container, and a keydown handler on it
     would need an ARIA role (a11y_no_static_element_interactions). -->
<svelte:window
  on:keydown={onKeydown}
  on:pointerdown={(e) => {
    if (recentEl?.open && !recentEl.contains(e.target)) recentEl.open = false;
    if (metaEl?.open && !metaEl.contains(e.target)) metaEl.open = false;
    if (moreActionsEl?.open && !moreActionsEl.contains(e.target)) moreActionsEl.open = false;
  }}
/>

{#if !note && !isNewRoute}
  <div class="page">
    <EmptyState title="Notiz nicht gefunden" text="Vielleicht wurde sie gelöscht." actionLabel="Zu den Notizen" action={() => navigate('/notes')} />
  </div>
{:else}
  <div class="page" class:immersive={$immersive}>
    <div class="note-bar">
      <nav class="crumbs" aria-label="Pfad">
        <a href="#/notes">Notizen</a>
        {#if note?.moduleId}
          {@const mod = modules.find((m) => m.id === note.moduleId)}
          {#if mod}
            <span aria-hidden="true">/</span>
            <a href="#{modulePath(mod.id)}">{mod.code || mod.title}</a>
            {#if noteTopic}
              <span aria-hidden="true">/</span>
              <a href="#{modulePath(mod.id)}">{noteTopic.name}</a>
            {/if}
          {/if}
        {/if}
        {#if recent.length}
          <details class="recent" bind:this={recentEl}>
            <summary>Zuletzt <Icon name="chevronDown" size={12} /></summary>
            <div class="recent-menu">
              {#each recent as n (n.id)}
                <a href="#{notePath(n.id)}" on:click={() => (recentEl.open = false)}>
                  <span>{n.title || 'Ohne Titel'}</span>
                  <small>{formatDate(dateKey(new Date(n.updatedAt || n.createdAt)), 'short')}</small>
                </a>
              {/each}
              <a class="new" href="#/notes/new" on:click={() => (recentEl.open = false)}><Icon name="plus" size={14} /> Neue Notiz</a>
            </div>
          </details>
        {/if}
      </nav>
      <div class="head-actions">
        {#if note && $aiReady}
          <AiButton label="KI fragen" kind="note" id={note.id} />
          <details class="more-actions" bind:this={moreActionsEl}>
            <summary class="icon-btn" aria-label="Weitere KI-Aktionen" title="Weitere KI-Aktionen">
              <Icon name="more" size={16} />
            </summary>
            <div class="more-menu">
              <AiButton label="Zusammenfassen" kind="note" id={note.id} prompt="Fasse diese Notiz in 5 Punkten zusammen." />
            </div>
          </details>
        {/if}
        <button
          class="btn btn-ghost btn-sm mode-btn"
          type="button"
          title={mode === 'read' ? `Bearbeiten (${isMac ? '⌘E' : 'Ctrl E'})` : `Leseansicht (${isMac ? '⌘E' : 'Ctrl E'})`}
          on:click={() => (mode === 'read' ? (mode = 'edit') : enterReadMode())}
        >
          {mode === 'read' ? 'Schreiben' : 'Lesen'}
        </button>
        <details class="meta-pop" bind:this={metaEl}>
          <summary class="icon-btn" class:has-meta={!!(moduleId || item || type !== 'note')} aria-label="Notiz-Details & Optionen" title="Details, Modul & Optionen">
            <Icon name="settings" size={16} />
          </summary>
          <div class="meta-sheet">
            <div class="meta-grid">
              <label class="meta-field">
                <span>Typ</span>
                <select class="select" bind:value={type} on:change={() => scheduleSave()}>
                  <option value="note">Notiz</option>
                  <option value="mistake">Fehler</option>
                  <option value="question">Frage</option>
                  <option value="summary">Zusammenfassung</option>
                </select>
              </label>
              <label class="meta-field">
                <span>Modul</span>
                <select class="select" bind:value={moduleId} on:change={onModuleChange}>
                  <option value="">Kein Modul</option>
                  {#each modules as m (m.id)}<option value={m.id}>{m.code ? `${m.code} · ` : ''}{m.title}</option>{/each}
                </select>
              </label>
            </div>
            {#if topics.length}
              <label class="meta-field">
                <span>Thema</span>
                <select class="select" bind:value={topicId} on:change={() => scheduleSave()}>
                  <option value="">Kein Thema</option>
                  {#each topics as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
                </select>
              </label>
            {/if}
            <label class="meta-field">
              <span>Gehört zu</span>
              <select class="select" value={item ? `${item.kind}:${item.id}` : ''} on:change={(e) => setItem(e.currentTarget.value)}>
                <option value="">Keine Verknüpfung</option>
                {#if item && !itemEntry}<option value={`${item.kind}:${item.id}`}>Eintrag gelöscht</option>{/if}
                {#if examChoices.length}
                  <optgroup label="Prüfungen">
                    {#each examChoices as e (e.id)}<option value={`exam:${e.id}`}>{e.title}</option>{/each}
                  </optgroup>
                {/if}
                {#if homeworkChoices.length}
                  <optgroup label="Hausaufgaben">
                    {#each homeworkChoices as h (h.id)}<option value={`homework:${h.id}`}>{h.title}</option>{/each}
                  </optgroup>
                {/if}
              </select>
            </label>
            <div class="meta-foot">
              <button
                class="btn btn-ghost btn-xs"
                type="button"
                on:click={() => {
                  suggestOpen = false;
                  mode = mode === 'source' ? 'edit' : 'source';
                  metaEl.open = false;
                }}
              >
                {mode === 'source' ? 'Live-Markdown' : 'Quelltext'}
              </button>
            </div>
          </div>
        </details>
        {#if note}
          <button
            class="icon-btn fav-btn"
            class:on={isFavorite}
            type="button"
            aria-pressed={isFavorite}
            aria-label={isFavorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}
            title={isFavorite ? 'Favorit (auf diesem Gerät)' : 'Zu Favoriten (auf diesem Gerät)'}
            on:click={() => toggleNoteFavorite(note.id)}
          ><Icon name="star" size={16} /></button>
        {/if}
        {#if !$mobileMode}
          <button
            class="icon-btn"
            type="button"
            aria-pressed={$immersive}
            aria-label={$immersive ? 'Ablenkungsfrei beenden' : 'Ablenkungsfrei'}
            title={$immersive ? 'Beenden (Esc)' : 'Ablenkungsfrei: alles ausser dem Text ausblenden (Ctrl Shift F)'}
            on:click={toggleImmersive}
          ><Icon name={$immersive ? 'compress' : 'expand'} size={16} /></button>
        {/if}
        <button class="icon-btn danger" type="button" aria-label="Notiz löschen" on:click={remove}><Icon name="trash" size={16} /></button>
      </div>
    </div>

    {#if mode !== 'read'}
      {#if standalone}
        <h1 class="sr-only">{title || firstLine || 'Notiz'}</h1>
      {/if}
      <input
        class="title-input"
        class:quiet={autoTitle && !title}
        bind:this={titleEl}
        bind:value={title}
        aria-label="Titel"
        placeholder={autoTitle ? 'Titel (optional — sonst erste Zeile)' : (firstLine || 'Ohne Titel')}
        on:input={() => (titleDirty = true)}
        on:blur={() => commitTitle()}
        on:keydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitTitle();
            focusBody(0);
          }
        }}
      />
      {#if !body.trim()}
        <details class="templates">
          <summary>Vorlage <span class="optional">optional</span></summary>
          <div class="tpl-chips">
            {#each TEMPLATES as tpl (tpl.key)}
              <button class="chip tpl-chip" type="button" title={tpl.hint} on:click={() => applyTemplate(tpl)}>
                <Icon name="file" size={13} /> {tpl.label}
              </button>
            {/each}
          </div>
        </details>
      {/if}
      <div class="editor-wrap" bind:this={editorWrapEl}>
        {#if mode === 'edit'}
          <LiveEditor
            bind:value={body}
            bind:api={liveApi}
            label="Notiztext"
            placeholder="Schreib los…"
            onKeydown={(e) => (onBodyKeydown(e), e.defaultPrevented)}
            on:input={(e) => { liveSuggest(e.detail.caret); scheduleSave(); }}
            on:caret={(e) => suggestOpen && liveSuggest(e.detail.caret)}
            on:blur={() => (suggestOpen = false)}
            on:ready={onEditorReady}
          />
        {:else}
        <textarea
          bind:this={bodyEl}
          class="body-input"
          bind:value={body}
          placeholder="Schreib los… [[Andere Notiz]] verlinkt."
          aria-label="Notiztext"
          on:input={(e) => { updateSuggestions(e); scheduleSave(); }}
          on:click={updateSuggestions}
          on:keydown={onBodyKeydown}
          on:blur={() => (suggestOpen = false)}
        ></textarea>
        {/if}

        {#if suggestOpen}
          <div class="suggest" role="listbox" aria-label="Links vorschlagen" style={`top:${suggestPos.top}px; left:${suggestPos.left}px`}>
            {#each suggestions as item, i (item.kind + item.label)}
              <button
                class="suggest-item"
                class:active={i === suggestActive}
                type="button"
                role="option"
                aria-selected={i === suggestActive}
                on:mousedown|preventDefault
                on:mouseenter={() => (suggestActive = i)}
                on:click={() => insertSuggestion(item)}
              >
                <Icon name={kindMeta(item.kind).icon} size={15} />
                <span class="suggest-label">{item.label}</span>
                <span class="suggest-sub">{item.sub}</span>
              </button>
            {/each}
            <div class="suggest-foot"><kbd>↑</kbd><kbd>↓</kbd> wählen · <kbd>↵</kbd> einfügen · <kbd>Esc</kbd></div>
          </div>
        {/if}
      </div>
    {:else}
      {#if standalone}
        <h1 class="read-title" class:sr-only={firstLine && firstLine === (title || note?.title)}>{title || note?.title || 'Ohne Titel'}</h1>
      {:else}
        <h2 class="read-title" class:sr-only={firstLine && firstLine === (title || note?.title)}>{title || note?.title || 'Ohne Titel'}</h2>
      {/if}
      {#if noteModule || type !== 'note' || savedAt || isNewRoute}
        <p class="note-meta-line">
          {#if noteModule}
            <a class="meta-module" href="#{modulePath(noteModule.id)}">
              <i style:background={noteModuleColor} aria-hidden="true"></i>
              <span>{noteModule.code || noteModule.title}</span>
            </a>
          {/if}
          {#if type !== 'note'}<span class="type">{typeLabel(type)}</span>{/if}
          {#if isNewRoute}
            <span>Neu</span>
          {:else if savedAt}
            <span class="meta-date">{dirty || titleDirty ? 'Speichert…' : `Zuletzt geändert ${formatDate(dateKey(new Date(savedAt)), 'short')}`}</span>
          {/if}
        </p>
      {/if}
      <!-- Shortcut only; «Schreiben» in the bar and Ctrl+E do the same by keyboard. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="reading note-body" on:click={writeHere}>
        {#if body.trim()}
          <MarkdownBody
            {body}
            resolveEntry={(target) => resolveLink($appState, target)}
            onLink={openLink}
            onCreate={createFromLink}
            onTag={openTag}
            onToggleTask={toggleTask}
          />
        {:else}
          <p class="muted">Noch kein Text.</p>
        {/if}
      </div>
    {/if}

    {#if mode !== 'read' && words > 0}
      <p class="foot-note">{words} {words === 1 ? 'Wort' : 'Wörter'}</p>
    {/if}

    {#if note && hasConnections && !$immersive}
      <section class="connections" aria-label="Verbindungen">
        <div class="section-title"><h2>Verbindungen</h2></div>

        {#if outgoing.length}
          <div class="conn-group">
            <p class="conn-label">Verlinkt zu</p>
            <div class="chips">
              {#each outgoing as item (item.target)}
                <button
                  class:unresolved={!item.entry}
                  class="chip conn-chip"
                  type="button"
                  on:click={() => openConnection(item)}
                  title={item.entry ? `${kindMeta(item.entry.kind).label}: ${item.entry.label}` : 'Notiz erstellen'}
                >
                  {#if !item.entry}
                    <Icon name="plus" size={13} />
                  {:else if item.entry.kind !== 'note'}
                    <Icon name={kindMeta(item.entry.kind).icon} size={13} />
                  {/if}
                  <span>{item.label || item.target}</span>
                  {#if !item.entry}
                    <span class="kind">erstellen</span>
                  {:else if item.entry.kind !== 'note'}
                    <span class="kind">{kindMeta(item.entry.kind).label}</span>
                  {/if}
                  {#if item.count > 1}<span class="count">{item.count}</span>{/if}
                </button>
              {/each}
            </div>
          </div>
        {/if}

        {#if back.length}
          <div class="conn-group">
            <p class="conn-label">Verlinkt von</p>
            <div class="chips">
              {#each back as source (source.id)}
                <a class="chip back-link" href="#{notePath(source.id)}">
                  <Icon name="notes" size={14} />
                  <span>{source.title || 'Ohne Titel'}</span>
                </a>
              {/each}
            </div>
          </div>
        {/if}

        {#if mentions.length}
          <div class="conn-group">
            <p class="conn-label">Erwähnt in</p>
            <div class="mentions">
              {#each mentions as source (source.id)}
                <div class="mention-row">
                  <a class="mention-title" href="#{notePath(source.id)}">{source.title || 'Ohne Titel'}</a>
                  <button class="btn btn-sm btn-ghost" type="button" on:click={() => linkMention(source)}>verlinken</button>
                </div>
              {/each}
            </div>
          </div>
        {/if}
      </section>
    {/if}

    {#if note && !$immersive}
      <section class="attachments-block">
        {#if note.attachments?.length}<div class="section-title"><h2>Dateien</h2></div>{/if}
        <AttachmentList attachments={note.attachments || []} ownerId={note.id} on:change={(e) => updateNote(note.id, { attachments: e.detail })} />
      </section>
    {/if}
    {#if siblings.length > 1 && !$immersive}
      <nav class="sib" aria-label="Notizen im selben Modul">
        {#if prevNote}<a href="#{notePath(prevNote.id)}" title={prevNote.title || 'Ohne Titel'} aria-label={`Vorherige Notiz: ${prevNote.title || 'Ohne Titel'}`}>‹ Vorherige</a>{:else}<span></span>{/if}
        <span class="mono">{siblingIndex + 1}/{siblings.length}</span>
        {#if nextNote}<a href="#{notePath(nextNote.id)}" title={nextNote.title || 'Ohne Titel'} aria-label={`Nächste Notiz: ${nextNote.title || 'Ohne Titel'}`}>Nächste ›</a>{:else}<span></span>{/if}
      </nav>
    {/if}
  </div>
{/if}

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    max-width: 740px;
    margin: 0 auto;
    padding-bottom: var(--space-7);
    min-width: 0;
  }
  .note-meta-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
    margin: -8px 0 4px;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  .meta-module {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ink-2);
    text-decoration: none;
    font-weight: 500;
  }
  .meta-module i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .meta-module:hover {
      color: var(--ink);
      text-decoration: underline;
    }
  }
  .note-meta-line .type {
    color: var(--ink-2);
    font-weight: 500;
  }
  .meta-date {
    font-variant-numeric: tabular-nums;
  }
  .note-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 40px;
    padding-bottom: var(--space-3);
    border-bottom: 1px solid var(--rule-soft);
  }
  .crumbs {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    flex: 1;
    font-size: var(--text-sm);
    color: var(--ink-3);
    white-space: nowrap;
  }
  .crumbs > a {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--ink-2);
    text-decoration: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .crumbs > a:hover {
      color: var(--ink);
      text-decoration: underline;
    }
  }
  .recent {
    position: relative;
    flex: none;
    margin-left: 2px;
  }
  .recent summary {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 28px;
    padding: 0 8px;
    border-radius: var(--radius-1);
    color: var(--ink-2);
    cursor: pointer;
    list-style: none;
    transition: transform 160ms var(--ease-out), opacity 160ms var(--ease-out);
  }
  .recent summary:active {
    transform: scale(0.97);
  }
  .recent summary::-webkit-details-marker {
    display: none;
  }
  .recent[open] summary {
    background: var(--surface-2);
    color: var(--ink);
  }
  @media (hover: hover) and (pointer: fine) {
    .recent summary:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  .recent-menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 45;
    width: min(280px, calc(100vw - 32px));
    max-height: min(360px, 60vh);
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-card);
    background: var(--glass-surface);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight), var(--glass-shadow);
    transform-origin: top left;
    animation: pop-in 160ms var(--ease-out);
  }
  .recent-menu a {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 36px;
    padding: 0 10px;
    border-radius: var(--radius-1);
    color: var(--ink);
    text-decoration: none;
  }
  .recent-menu a:focus-visible {
    background: var(--surface-2);
  }
  @media (hover: hover) and (pointer: fine) {
    .recent-menu a:hover {
      background: var(--surface-2);
    }
  }
  .recent-menu a span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .recent-menu small {
    flex: none;
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  .recent-menu .new {
    justify-content: flex-start;
    gap: 6px;
    margin-top: 4px;
    border-top: 1px solid var(--rule-soft);
    border-radius: 0 0 var(--radius-1) var(--radius-1);
    color: var(--accent-strong);
    font-weight: 550;
  }
  .type {
    color: var(--ink-2);
    font-weight: 600;
  }
  .sib {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    gap: var(--space-3);
    padding-top: var(--space-3);
    border-top: 1px solid var(--rule-soft);
    color: var(--ink-3);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
  .sib a {
    color: var(--ink-2);
    text-decoration: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .sib a:hover {
      color: var(--ink);
      text-decoration: underline;
    }
  }
  .sib > :last-child {
    text-align: right;
  }
  .foot-note {
    color: var(--ink-3);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }
  /* Writing only: the page is the text. The bar comes back under the pointer. */
  .immersive {
    max-width: 720px;
    padding-top: 6vh;
  }
  .immersive .note-bar {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 2;
    margin: 0;
    padding: 14px 20px;
    border-bottom: 0;
    background: color-mix(in srgb, var(--surface) 88%, transparent);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    opacity: 0;
    transition: opacity 220ms var(--ease-out);
  }
  .immersive .note-bar:focus-within {
    opacity: 1;
  }
  @media (hover: hover) and (pointer: fine) {
    .immersive .note-bar:hover {
      opacity: 1;
    }
  }
  .immersive .foot-note {
    position: fixed;
    right: 20px;
    bottom: 14px;
    margin: 0;
  }
  .head-actions {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
  }
  .mode-btn {
    color: var(--ink-2);
    font-weight: 500;
  }
  .meta-pop {
    position: relative;
  }
  .meta-pop summary {
    list-style: none;
    position: relative;
  }
  .meta-pop summary::-webkit-details-marker {
    display: none;
  }
  .meta-pop summary.has-meta::after {
    content: '';
    position: absolute;
    top: 6px;
    right: 6px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
  }
  .meta-sheet {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 40;
    width: min(320px, calc(100vw - 32px));
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    background: var(--glass-surface);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-card);
    box-shadow: var(--glass-highlight), var(--glass-shadow);
    transform-origin: top right;
    animation: pop-in 160ms var(--ease-out);
  }
  @keyframes pop-in {
    from {
      opacity: 0;
      transform: translate3d(0, -4px, 0) scale(0.97);
    }
  }
  .meta-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  .meta-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .meta-field > span {
    font-size: var(--text-xs);
    color: var(--ink-3);
    font-weight: 500;
  }
  .meta-field .select {
    min-height: 36px;
    padding: 0 10px;
    font-size: var(--text-sm);
  }
  .meta-foot {
    display: flex;
    justify-content: flex-end;
    padding-top: var(--space-2);
    border-top: 1px solid var(--rule-soft);
  }
  /* Toolbar buttons: borderless until hovered, same height as the mode button. */
  .icon-btn {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 0;
    border-radius: var(--radius-2);
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
    transition: transform 160ms var(--ease-out), opacity 160ms var(--ease-out);
  }
  .icon-btn:active {
    transform: scale(0.96);
  }
  @media (hover: hover) and (pointer: fine) {
    .icon-btn:hover {
      color: var(--ink);
      background: var(--surface-2);
    }
    .icon-btn.danger:hover {
      color: var(--danger);
      background: var(--danger-soft);
    }
  }
  .title-input {
    width: 100%;
    padding: 4px 0 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-read);
    font-size: clamp(1.75rem, 3.6vw, 2.25rem);
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }
  .title-input::placeholder {
    color: var(--ink-3);
    opacity: 0.7;
  }
  /* Without a title of its own the page belongs to the text. */
  .title-input.quiet {
    font-family: var(--font-ui);
    font-size: var(--text-sm);
    font-weight: 450;
    letter-spacing: 0;
  }
  .title-input.quiet::placeholder {
    opacity: 1;
  }
  .title-input:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
    outline-offset: 4px;
    border-radius: var(--radius-1);
  }
  .templates {
    color: var(--ink-3);
    font-size: var(--text-sm);
  }
  .templates summary {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 8px;
    border-radius: var(--radius-1);
    cursor: pointer;
    list-style: none;
  }
  .templates summary::-webkit-details-marker {
    display: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .templates summary:hover {
      background: var(--surface-2);
      color: var(--ink);
    }
  }
  .optional {
    margin-left: 2px;
    color: var(--ink-3);
    font-size: 10px;
  }
  .tpl-chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding: 6px 8px;
  }
  .tpl-chip {
    cursor: pointer;
    font: inherit;
    font-size: var(--text-xs);
    transition: transform 160ms var(--ease-out);
  }
  .tpl-chip:active {
    transform: scale(0.97);
  }
  @media (hover: hover) and (pointer: fine) {
    .tpl-chip:hover {
      background: var(--accent-soft);
      color: var(--accent-strong);
    }
  }
  .editor-wrap {
    position: relative;
    margin-top: var(--space-1);
  }
  .body-input {
    width: 100%;
    min-height: 360px;
    padding: var(--space-4);
    border: 1px solid var(--rule);
    border-radius: var(--radius-soft);
    background: var(--surface-soft);
    color: var(--ink);
    font-family: var(--font-read);
    font-size: var(--text-lg);
    line-height: 1.75;
    resize: vertical;
  }
  @media (hover: hover) and (pointer: fine) {
    .body-input:hover {
      border-color: var(--rule-strong);
    }
  }
  .body-input:focus {
    border-color: var(--accent);
    background: var(--surface);
  }
  .body-input:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
  .suggest {
    position: absolute;
    z-index: 40;
    width: min(280px, calc(100vw - 32px));
    max-width: 100%;
    padding: var(--space-1);
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-card);
    background: var(--glass-surface);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight), var(--glass-shadow);
  }
  .suggest-item {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: 36px;
    padding: var(--space-1) var(--space-2);
    border: 0;
    border-radius: var(--radius-2);
    background: transparent;
    color: var(--ink);
    font-size: var(--text-sm);
    text-align: left;
  }
  .suggest-item.active {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .suggest-label {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .suggest-sub {
    font-size: 0.6875rem;
    color: var(--ink-3);
  }
  .suggest-foot {
    padding: var(--space-2);
    border-top: 1px solid var(--rule-soft);
    font-size: 0.6875rem;
    color: var(--ink-3);
  }
  kbd {
    padding: 1px 5px;
    border: 1px solid var(--rule-strong);
    border-radius: 4px;
    background: var(--surface-2);
    font-family: var(--font-mono);
    font-size: 0.6875rem;
  }
  .read-title {
    margin: 4px 0 0;
    font-family: var(--font-read);
    font-size: clamp(1.75rem, 3.6vw, 2.25rem);
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }
  .note-body {
    min-height: 240px;
    margin-top: var(--space-1);
    cursor: text;
  }
  .connections,
  .attachments-block {
    margin-top: var(--space-2);
    padding-top: var(--space-4);
    border-top: 1px solid var(--rule-soft);
  }
  .conn-group + .conn-group {
    margin-top: var(--space-3);
  }
  .conn-label {
    margin-bottom: var(--space-1);
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--ink-3);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .conn-chip {
    cursor: pointer;
    font: inherit;
    font-size: var(--text-xs);
    transition: transform 160ms var(--ease-out);
  }
  .conn-chip:active {
    transform: scale(0.97);
  }
  .conn-chip.unresolved {
    border-style: dashed;
    border-color: var(--rule-strong);
    background: transparent;
    color: var(--ink-2);
  }
  @media (hover: hover) and (pointer: fine) {
    .conn-chip:hover {
      background: var(--accent-soft);
      color: var(--accent-strong);
    }
    .conn-chip.unresolved:hover {
      border-color: var(--accent);
      color: var(--accent-strong);
    }
  }
  .more-actions {
    position: relative;
  }
  .more-actions summary {
    cursor: pointer;
    list-style: none;
  }
  .more-actions summary::-webkit-details-marker {
    display: none;
  }
  .more-menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 30;
    padding: var(--space-1);
    border: 1px solid var(--glass-border);
    border-radius: var(--radius-control);
    background: var(--glass-surface);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-highlight), var(--glass-shadow);
    transform-origin: top right;
    animation: pop-in 160ms var(--ease-out);
  }
  @media (prefers-reduced-transparency: reduce) {
    .recent-menu,
    .meta-sheet,
    .suggest,
    .more-menu {
      background: var(--surface);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
  }
  .more-menu :global(.ai-btn) {
    white-space: nowrap;
  }
  .conn-chip .kind {
    font-size: 0.6875rem;
    color: var(--ink-3);
  }
  .conn-chip .count {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: 0.6875rem;
    color: var(--ink-3);
  }
  .back-link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    text-decoration: none;
  }
  .mentions {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .mention-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--rule-soft);
    border-radius: var(--radius-2);
  }
  .mention-title {
    color: var(--ink-2);
    font-size: var(--text-sm);
    text-decoration: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (hover: hover) and (pointer: fine) {
    .mention-title:hover {
      color: var(--ink);
      text-decoration: underline;
    }
  }
  .fav-btn.on {
    color: var(--warn);
  }
  .fav-btn.on :global(svg) {
    fill: currentColor;
  }
  @media (max-width: 600px) {
    .note-bar {
      flex-wrap: wrap;
      gap: 6px;
      padding-bottom: var(--space-2);
    }
    .crumbs > a,
    .recent summary {
      min-height: 44px;
    }
    .head-actions {
      flex-wrap: nowrap;
      justify-content: flex-start;
      width: 100%;
    }
    .head-actions .mode-btn {
      margin-right: auto;
      padding-left: 0;
    }
    .recent-menu,
    .meta-sheet {
      position: fixed;
      top: auto;
      right: 12px;
      left: 12px;
      width: auto;
      max-width: none;
      margin-top: 6px;
    }
    .meta-field .select {
      min-height: 44px;
    }
    .meta-grid {
      grid-template-columns: 1fr;
    }
  }
  :global(:root[data-phone]) .icon-btn {
    width: 44px;
    height: 44px;
  }
  :global(:root[data-phone]) .crumbs > a,
  :global(:root[data-phone]) .recent summary,
  :global(:root[data-phone]) .templates summary,
  :global(:root[data-phone]) .tpl-chip,
  :global(:root[data-phone]) .conn-chip,
  :global(:root[data-phone]) .back-link,
  :global(:root[data-phone]) .sib a {
    min-height: 44px;
  }
  :global(:root[data-phone]) .sib a {
    display: inline-flex;
    align-items: center;
  }
  :global(:root[data-phone]) .recent-menu,
  :global(:root[data-phone]) .meta-sheet {
    position: fixed;
    top: auto;
    right: 12px;
    left: 12px;
    width: auto;
    max-width: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .recent summary,
    .recent-menu,
    .immersive .note-bar,
    .meta-sheet,
    .icon-btn,
    .tpl-chip,
    .conn-chip,
    .more-menu {
      animation: none;
      transition: none;
    }
  }
</style>
