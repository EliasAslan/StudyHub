/**
 * The note editor's "live preview": CodeMirror 6 with the Markdown parser.
 * Markdown is shown formatted while writing (headings large, **bold** bold,
 * [[links]] as links); the raw marks only appear on the line the cursor is
 * on, so they stay editable. The text itself is plain Markdown, exactly as
 * before: nothing about how notes are stored or synced changes.
 *
 * Loaded on demand from LiveEditor.svelte, so the rest of the app does not
 * download it.
 */
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, Decoration, ViewPlugin, WidgetType, keymap, placeholder as cmPlaceholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { syntaxTree, Language, LanguageSupport, defineLanguageFacet } from '@codemirror/language';
import { parser as mdParser, GFM } from '@lezer/markdown';

// Markdown without the HTML/code-language add-ons of @codemirror/lang-markdown,
// which would triple the download for nothing a note needs.
const markdownSupport = () => new LanguageSupport(new Language(defineLanguageFacet({ block: { open: '<!--', close: '-->' } }), mdParser.configure(GFM), [], 'markdown'));

const hide = Decoration.replace({});
const mark = (cls) => Decoration.mark({ class: cls });
const MARKS = {
  StrongEmphasis: mark('cm-md-strong'),
  Emphasis: mark('cm-md-em'),
  InlineCode: mark('cm-md-code'),
  Strikethrough: mark('cm-md-strike'),
  Link: mark('cm-md-link'),
};
const LINES = {
  ATXHeading1: Decoration.line({ class: 'cm-md-h1' }),
  ATXHeading2: Decoration.line({ class: 'cm-md-h2' }),
  ATXHeading3: Decoration.line({ class: 'cm-md-h3' }),
  ATXHeading4: Decoration.line({ class: 'cm-md-h4' }),
  ATXHeading5: Decoration.line({ class: 'cm-md-h4' }),
  ATXHeading6: Decoration.line({ class: 'cm-md-h4' }),
  Blockquote: Decoration.line({ class: 'cm-md-quote' }),
  FencedCode: Decoration.line({ class: 'cm-md-fence' }),
};
const wikiMark = mark('cm-md-wiki');
const tagMark = mark('cm-md-tag');

class BulletWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-md-bullet';
    span.textContent = '•';
    return span;
  }
}
const bullet = Decoration.replace({ widget: new BulletWidget() });

class CheckWidget extends WidgetType {
  constructor(checked, pos) {
    super();
    this.checked = checked;
    this.pos = pos;
  }
  eq(other) {
    return other.checked === this.checked && other.pos === this.pos;
  }
  toDOM(view) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = this.checked;
    box.className = 'cm-md-check';
    box.setAttribute('aria-label', this.checked ? 'Erledigt' : 'Offen');
    box.addEventListener('mousedown', (e) => e.preventDefault());
    box.addEventListener('click', (e) => {
      e.preventDefault();
      view.dispatch({ changes: { from: this.pos + 1, to: this.pos + 2, insert: this.checked ? ' ' : 'x' } });
    });
    return box;
  }
  ignoreEvent(event) {
    return event.type === 'mousedown' || event.type === 'click';
  }
}

/** Lines the selection touches show their raw Markdown. */
function activeLines(state) {
  const lines = new Set();
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number;
    const b = state.doc.lineAt(r.to).number;
    for (let n = a; n <= b; n++) lines.add(n);
  }
  return lines;
}

function build(view) {
  const { state } = view;
  const active = view.hasFocus ? activeLines(state) : new Set();
  const decos = [];
  const lineOf = (pos) => state.doc.lineAt(pos).number;

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const name = node.name;
        if (LINES[name]) {
          const first = state.doc.lineAt(node.from);
          const last = state.doc.lineAt(node.to);
          for (let n = first.number; n <= last.number; n++) {
            decos.push({ from: state.doc.line(n).from, to: state.doc.line(n).from, deco: LINES[name], line: true });
          }
        }
        if (MARKS[name]) decos.push({ from: node.from, to: node.to, deco: MARKS[name] });
        const onActive = active.has(lineOf(node.from));
        if (onActive) return;
        if (name === 'HeaderMark') {
          // "## " including the space after it.
          const end = Math.min(state.doc.lineAt(node.from).to, node.to + 1);
          decos.push({ from: node.from, to: end, deco: hide });
        } else if (name === 'EmphasisMark' || name === 'CodeMark' || name === 'StrikethroughMark') {
          if (node.node.parent?.name !== 'FencedCode') decos.push({ from: node.from, to: node.to, deco: hide });
        } else if (name === 'QuoteMark') {
          const end = Math.min(state.doc.lineAt(node.from).to, node.to + 1);
          decos.push({ from: node.from, to: end, deco: hide });
        } else if (name === 'ListMark') {
          const text = state.doc.sliceString(node.from, node.to);
          const after = state.doc.sliceString(node.to, node.to + 5);
          const task = /^ \[[ xX]\](?: |$)/.exec(after);
          if (task) {
            const checked = /x/i.test(after[2]);
            decos.push({ from: node.from, to: node.to + 1, deco: hide });
            decos.push({ from: node.to + 1, to: node.to + 4, deco: Decoration.replace({ widget: new CheckWidget(checked, node.to + 1) }) });
          } else if (text === '-' || text === '*' || text === '+') {
            decos.push({ from: node.from, to: node.to, deco: bullet });
          }
        }
      },
    });

    // [[Wiki links]] and #tags are not Markdown syntax: find them per line, skipping code.
    const tree = syntaxTree(state);
    const inCode = (at) => {
      let cur = tree.resolveInner(at, 1);
      while (cur) {
        if (cur.name === 'FencedCode' || cur.name === 'InlineCode' || cur.name === 'CodeText') return true;
        cur = cur.parent;
      }
      return false;
    };
    let pos = from;
    while (pos <= to) {
      const line = state.doc.lineAt(pos);
      const onActive = active.has(line.number);
      const text = line.text;
      for (const m of text.matchAll(/\[\[([^\[\]\n|]+)(\|[^\[\]\n]*)?\]\]/g)) {
        const start = line.from + m.index;
        if (inCode(start)) continue;
        const end = start + m[0].length;
        if (onActive) {
          decos.push({ from: start, to: end, deco: wikiMark });
        } else {
          const label = m[2] ? m[2].slice(1) : m[1];
          const labelFrom = m[2] ? start + 2 + m[1].length + 1 : start + 2;
          decos.push({ from: start, to: labelFrom, deco: hide });
          decos.push({ from: labelFrom, to: labelFrom + label.length, deco: wikiMark });
          decos.push({ from: labelFrom + label.length, to: end, deco: hide });
        }
      }
      for (const m of text.matchAll(/(^|\s)(#[\p{L}\d_-]+)/gu)) {
        if (/^#{1,6}$/.test(m[2])) continue;
        const start = line.from + m.index + m[1].length;
        if (inCode(start)) continue;
        decos.push({ from: start, to: start + m[2].length, deco: tagMark });
      }
      pos = line.to + 1;
    }
  }

  const seenLines = new Set();
  const ranges = [];
  for (const d of decos) {
    if (d.line) {
      const key = `${d.from}:${d.deco.spec.class}`;
      if (seenLines.has(key)) continue;
      seenLines.add(key);
    }
    if (d.to < d.from) continue;
    ranges.push(d.deco.range(d.from, d.to));
  }
  return Decoration.set(ranges, true);
}

const livePreview = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = build(view);
    }
    update(u) {
      if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged) this.decorations = build(u.view);
    }
  },
  { decorations: (v) => v.decorations },
);

/**
 * Create the editor in `parent`.
 * opts: { value, placeholder, label, onChange(value, caret), onCaret(caret), onKeydown(event) → handled, onBlur() }
 */
export function createLiveEditor(parent, opts = {}) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: opts.value || '',
      extensions: [
        history(),
        Prec.highest(
          EditorView.domEventHandlers({
            keydown: (event) => Boolean(opts.onKeydown?.(event)),
            blur: () => {
              opts.onBlur?.();
              return false;
            },
          }),
        ),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        markdownSupport(),
        livePreview,
        EditorView.lineWrapping,
        cmPlaceholder(opts.placeholder || ''),
        EditorView.contentAttributes.of({ 'aria-label': opts.label || 'Text', 'aria-multiline': 'true', spellcheck: 'true' }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) opts.onChange?.(u.state.doc.toString(), u.state.selection.main.head);
          else if (u.selectionSet) opts.onCaret?.(u.state.selection.main.head);
        }),
      ],
    }),
  });

  return {
    view,
    getValue: () => view.state.doc.toString(),
    setValue(value) {
      const current = view.state.doc.toString();
      if (value === current) return;
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    },
    getCaret: () => view.state.selection.main.head,
    setCaret(pos) {
      const p = Math.max(0, Math.min(pos, view.state.doc.length));
      view.dispatch({ selection: { anchor: p }, scrollIntoView: true });
    },
    focus: () => view.focus(),
    /** Caret position in viewport pixels, or null. */
    caretCoords: () => view.coordsAtPos(view.state.selection.main.head),
    destroy: () => view.destroy(),
  };
}
