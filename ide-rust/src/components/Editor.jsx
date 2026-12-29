import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, ViewPlugin, drawSelection, gutter, highlightSpecialChars, hoverTooltip, keymap, tooltips } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, toggleComment } from '@codemirror/commands';
import { StreamLanguage, bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, completeAnyWord, completionKeymap, snippet } from '@codemirror/autocomplete';
import { setDiagnostics } from '@codemirror/lint';
import { rust } from '@codemirror/lang-rust';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { javascript } from '@codemirror/lang-javascript';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { tagHighlighter, tags as t } from '@lezer/highlight';
import { useIde } from '../context';
import { problems, modelOfLine } from '../lib/rust';
import { flushEditor, live, memory } from '../lib/editorState';
import { ICONS } from '../data/icons';
import { Btn } from './Icon';
import './editor.css';

// Mismas clases de color que la maqueta: k, s, c, n y t
const colors = syntaxHighlighting(tagHighlighter([
  { tag: [t.keyword, t.self, t.modifier, t.operatorKeyword, t.bool, t.heading], class: 'k' },
  { tag: [t.string, t.character, t.special(t.string)], class: 's' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], class: 'c' },
  { tag: [t.number, t.integer, t.float, t.literal], class: 'n' },
  { tag: [t.typeName, t.className, t.namespace, t.macroName, t.propertyName, t.definition(t.typeName)], class: 't' },
]));
function language(path) {
  const ext = path.split('.').pop().toLowerCase();
  if (ext === 'rs' || ext === 'wgsl') return rust();
  if (ext === 'json') return json();
  if (ext === 'md') return markdown();
  if (/^(jsx?|mjs|tsx?)$/.test(ext)) return javascript({ jsx: true, typescript: ext.startsWith('t') });
  if (ext === 'toml' || ext === 'lock') return StreamLanguage.define(toml);
  return [];
}

// ---------- Margen: número, punto de interrupción, error, línea detenida e icono 3D ----------
const setMarks = StateEffect.define();
const marks = StateField.define({
  create: () => ({ bp: new Set(), err: new Set(), stop: -1 }),
  update: (value, tr) => tr.effects.reduce((v, e) => (e.is(setMarks) ? e.value : v), value),
});
class LineMark extends GutterMarker {
  constructor(n, cls, model) { super(); this.n = n; this.cls = cls; this.model = model; }
  eq(o) { return o.n === this.n && o.cls === this.cls && o.model === this.model; }
  toDOM() {
    const row = document.createElement('div');
    row.className = 'gl' + this.cls;
    const number = document.createElement('button');
    number.title = 'Punto de interrupción';
    number.textContent = this.n;
    row.append(number);
    if (this.model) {
      const box = document.createElement('button');
      box.className = 'hi g3d'; box.title = 'Ver 3D';
      box.innerHTML = `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS.box}</svg>`;
      row.append(box);
    }
    return row;
  }
}
const margin = gutter({
  class: 'margen',
  lineMarker(view, block) {
    const line = view.state.doc.lineAt(block.from), i = line.number - 1, m = view.state.field(marks);
    return new LineMark(line.number, (m.bp.has(i) ? ' bp' : '') + (m.err.has(i) ? ' err' : '') + (m.stop === i ? ' stop' : ''), !!modelOfLine(line.text));
  },
  lineMarkerChange: (u) => u.docChanged || u.startState.field(marks) !== u.state.field(marks),
  domEventHandlers: {
    mousedown(view, block, event) {
      const line = view.state.doc.lineAt(block.from);
      if (event.target.closest('.g3d')) live.ide.setFloating(modelOfLine(line.text));
      else live.ide.toggleBreakpoint(live.path, line.number - 1);
      return true;
    },
  },
});

// ---------- Modo enfoque ----------
const dim = Decoration.line({ class: 'apagada' });
const focusMode = ViewPlugin.fromClass(class {
  constructor(view) { this.on = live.ide?.focus; this.decorations = this.build(view); }
  update(u) { if (this.on !== live.ide.focus || u.docChanged || u.selectionSet || u.viewportChanged) { this.on = live.ide.focus; this.decorations = this.build(u.view); } }
  build(view) {
    if (!this.on) return Decoration.none;
    const { doc, selection } = view.state, at = doc.lineAt(selection.main.head).number, out = [];
    for (const { from, to } of view.visibleRanges) {
      for (let pos = from; pos <= to;) { const l = doc.lineAt(pos); if (Math.abs(l.number - at) > 3) out.push(dim.range(l.from)); pos = l.to + 1; }
    }
    return Decoration.set(out);
  }
}, { decorations: (v) => v.decorations });

// ---------- rust-analyzer ----------
const position = (doc, pos) => { const l = doc.lineAt(pos); return { line: l.number - 1, character: pos - l.from }; };
const offset = (doc, p) => (p.line >= doc.lines ? doc.length : Math.min(doc.line(p.line + 1).from + p.character, doc.line(p.line + 1).to));
const KINDS = { 2: 'method', 3: 'function', 4: 'function', 5: 'property', 6: 'variable', 7: 'class', 8: 'interface', 9: 'namespace', 13: 'enum', 14: 'keyword', 20: 'enum', 21: 'constant', 22: 'class', 25: 'type' };
const toSnippet = (text) => text.replace(/\$\{0:?([^}]*)\}|\$0/g, (_, x) => `\${${x ?? ''}}`).replace(/\$(\d+)/g, '${$1}');

async function complete(context) {
  const ra = live.ide.lsp.current, word = context.matchBefore(/\w*$/), before = context.state.sliceDoc(Math.max(0, word.from - 2), word.from);
  const trigger = /(\.|::)$/.test(before);
  if (!context.explicit && !trigger && word.to - word.from < 2) return null;
  if (!ra?.ready || !live.path.endsWith('.rs')) return completeAnyWord(context);
  const result = await ra.at('textDocument/completion', live.path, position(context.state.doc, context.pos), { context: { triggerKind: 1 } });
  if (context.aborted || !result) return null;
  const items = Array.isArray(result) ? result : result.items;
  return {
    from: word.from,
    validFor: Array.isArray(result) || !result.isIncomplete ? /^\w*$/ : undefined,
    options: items.map((item) => {
      const text = item.textEdit?.newText ?? item.insertText ?? item.label;
      return {
        label: item.filterText ?? item.label, displayLabel: item.label, detail: item.labelDetails?.description ?? item.detail, type: KINDS[item.kind],
        boost: item.preselect ? 50 : 0,
        apply: item.insertTextFormat === 2 ? snippet(toSnippet(text)) : text,
      };
    }),
  };
}
const help = hoverTooltip(async (view, pos) => {
  const doc = view.state.doc, word = view.state.wordAt(pos);
  if (!word) return null;
  const result = await live.ide.lsp.current?.at('textDocument/hover', live.path, position(doc, pos));
  const text = result?.contents?.value;
  if (!text) return null;
  return { pos: word.from, end: word.to, above: true, create: () => { const dom = document.createElement('div'); dom.className = 'ayuda mono'; dom.textContent = text.slice(0, 1500); return { dom }; } };
});
function goToDefinition(view, pos = view.state.selection.main.head) {
  const ra = live.ide.lsp.current;
  ra?.at('textDocument/definition', live.path, position(view.state.doc, pos)).then((r) => {
    const target = [r].flat()[0], path = target && ra.pathOf(target.uri ?? target.targetUri);
    if (path) live.ide.goLine(path, (target.range ?? target.targetSelectionRange).start.line);
    else if (target) live.ide.setToast('La definición está fuera del proyecto');
  });
  return true;
}

// ---------- Cambios ----------
const onUpdate = EditorView.updateListener.of((u) => {
  const { ide, path } = live;
  if (u.docChanged) {
    if (!u.transactions.some((tr) => tr.isUserEvent('externo'))) {
      const edits = [];
      u.changes.iterChanges((a, b, _c, _d, text) => edits.unshift({ range: { start: position(u.startState.doc, a), end: position(u.startState.doc, b) }, text: text.toString() }));
      ide.lsp.current?.edit(path, edits);
      clearTimeout(live.timer);
      live.timer = setTimeout(flushEditor, 150);
    }
    // Los puntos de interrupción siguen a su línea
    const bp = ide.breakpoints[path];
    if (bp?.size && u.startState.doc.lines !== u.state.doc.lines) {
      const old = u.startState.doc;
      ide.setBreakpointLines(path, new Set([...bp].filter((i) => i < old.lines).map((i) => u.state.doc.lineAt(u.changes.mapPos(old.line(i + 1).to, -1)).number - 1)));
    }
  }
  if (u.docChanged || u.selectionSet) live.onCursor?.(u.view);
});

const extensions = (path) => [
  marks, margin, highlightSpecialChars(), history(), drawSelection(), indentOnInput(), indentUnit.of('    '), EditorState.tabSize.of(4),
  bracketMatching(), closeBrackets(), colors, language(path), focusMode, help, onUpdate,
  tooltips({ parent: document.body }),
  autocompletion({ override: [complete], maxRenderedOptions: 60, icons: false, tooltipClass: () => 'sugerencias' }),
  EditorView.contentAttributes.of({ 'aria-label': 'Editor de código', spellcheck: 'false' }),
  EditorView.domEventHandlers({
    mousedown(e, view) {
      if (!e.ctrlKey || e.button) return false;
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
      return pos != null && goToDefinition(view, pos);
    },
  }),
  keymap.of([
    { key: 'Tab', run: (v) => acceptCompletion(v) || (v.state.selection.main.empty ? (v.dispatch(v.state.replaceSelection('    '), { userEvent: 'input' }), true) : indentMore(v)), shift: indentLess },
    { key: 'F12', run: (v) => goToDefinition(v) },
    { key: 'Ctrl-7', run: toggleComment }, { key: 'Ctrl-Shift-7', run: toggleComment },
    ...closeBracketsKeymap, ...completionKeymap, ...historyKeymap, ...defaultKeymap,
  ]),
];

export function Editor() {
  const ide = useIde();
  const { cur, files } = ide;
  const text = files[cur];
  const box = useRef(null), view = useRef(null);
  const [find, setFind] = useState(false);
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [scrub, setScrub] = useState(null);
  live.ide = ide;

  useEffect(() => {
    const kept = memory.get(cur);
    const state = kept?.state.doc.toString() === text ? kept.state : EditorState.create({ doc: text, extensions: extensions(cur) });
    live.path = cur;
    live.onCursor = readCursor;
    const v = new EditorView({ state, parent: box.current });
    view.current = live.view = v;
    v.dom.querySelector('.cm-gutters').id = 'gut';
    if (kept) requestAnimationFrame(() => { v.scrollDOM.scrollTop = kept.top; });
    v.focus();
    readCursor(v);
    return () => {
      flushEditor();
      memory.set(cur, { state: v.state, top: v.scrollDOM.scrollTop });
      if (memory.size > 40) memory.delete(memory.keys().next().value);
      v.destroy();
    };
  }, []);

  // El texto cambió fuera del editor (recuperar versión, snippet, disco…)
  useEffect(() => {
    const v = view.current;
    if (live.timer || text === undefined || v.state.doc.toString() === text) return;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text }, userEvent: 'externo' });
  }, [text]);

  // Errores: de rust-analyzer si está listo; si no, la revisión básica
  const ready = ide.lsp.current?.ready && cur.endsWith('.rs');
  const list = ready ? ide.diagnostics[cur] : null;
  const stop = ide.debug?.p === cur ? ide.debug.i : -1, bp = ide.breakpoints[cur];
  useEffect(() => {
    const v = view.current, doc = v.state.doc;
    const found = ready
      ? (list ?? []).filter((d) => d.severity <= 3).map((d) => ({ from: offset(doc, d.range.start), to: offset(doc, d.range.end), severity: ['error', 'error', 'warning', 'info'][d.severity], message: d.message }))
      : problems(cur, text).filter(([i]) => i < doc.lines).map(([i, message]) => ({ from: doc.line(i + 1).from, to: doc.line(i + 1).to, severity: 'error', message }));
    v.dispatch(setDiagnostics(v.state, found.map((d) => ({ ...d, to: Math.max(d.from, d.to) }))));
    v.dispatch({ effects: setMarks.of({ bp: bp ?? new Set(), err: new Set(found.filter((d) => d.severity === 'error').map((d) => doc.lineAt(d.from).number - 1)), stop }) });
  }, [ready ? list : text, ready, bp, stop]);
  useEffect(() => { view.current.dispatch({}); }, [ide.focus]);
  useEffect(() => { view.current.requestMeasure(); }, [ide.fonts, ide.personal]);

  useEffect(() => {
    const show = () => setFind(true);
    addEventListener('ide:find', show);
    return () => removeEventListener('ide:find', show);
  }, []);
  useEffect(() => {
    if (ide.jump?.path !== cur) return;
    const v = view.current, line = v.state.doc.line(Math.min(v.state.doc.lines, ide.jump.line + 1));
    v.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) });
    v.focus();
  }, [ide.jump]);

  function readCursor(v) {
    const { doc, selection } = v.state, at = selection.main.head, line = doc.lineAt(at), col = at - line.from;
    ide.setCursor((c) => (c.line === line.number - 1 && c.col === col ? c : { line: line.number - 1, col }));
    // Deslizar números: busca el número bajo el cursor
    let i = col, j = col;
    while (i && /[\d.]/.test(line.text[i - 1])) i--;
    while (j < line.text.length && /[\d.]/.test(line.text[j])) j++;
    const word = line.text.slice(i, j);
    const ok = /^\d+(\.\d+)?$/.test(word) && !/\w/.test(line.text[i - 1] || '');
    setScrub((s) => (!ok ? null : s?.dragging ? s : { i: line.from + i, j: line.from + j, word, max: +word ? +word * 3 : word.includes('.') ? 1 : 10 }));
  }

  const matches = () => {
    const all = view.current?.state.doc.toString() ?? '', out = [];
    if (query) for (let i = all.indexOf(query); i >= 0; i = all.indexOf(query, i + query.length)) out.push(i);
    return out;
  };
  const findNext = () => {
    const v = view.current, all = matches();
    if (!all.length) return;
    const i = all.find((x) => x >= v.state.selection.main.to) ?? all[0];
    v.dispatch({ selection: { anchor: i, head: i + query.length }, effects: EditorView.scrollIntoView(i, { y: 'center' }) });
  };
  const replaceAll = () => view.current.dispatch({ changes: matches().map((from) => ({ from, to: from + query.length, insert: replacement })), userEvent: 'input.replace' });
  const closeFind = () => { setFind(false); view.current.focus(); };

  return (
    <div className="editor">
      {find && (
        <div id="find" onKeyDown={(e) => e.key === 'Escape' && closeFind()}>
          <input placeholder="Buscar" aria-label="Buscar" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && findNext()} />
          <input placeholder="Reemplazar con" aria-label="Reemplazar con" value={replacement} onChange={(e) => setReplacement(e.target.value)} />
          <button onClick={findNext}>Siguiente</button>
          <button onClick={replaceAll}>Reemplazar todo</button>
          <span>{query ? `${matches().length} resultados` : ''}</span>
          <Btn icon="x" aria-label="Cerrar" onClick={closeFind} />
        </div>
      )}
      <div id="src" className="ed" ref={box} />
      {scrub && createPortal(
        <div id="scrub">
          <span>Ajustar</span>
          <input type="range" aria-label="Valor" min="0" max={scrub.max} step={scrub.word.includes('.') ? 1 / 10 ** scrub.word.split('.')[1].length : 1} value={+scrub.word}
            onPointerUp={() => setScrub((s) => s && { ...s, dragging: false })}
            onChange={(e) => {
              const word = (+e.target.value).toFixed((scrub.word.split('.')[1] || '').length);
              setScrub({ ...scrub, word, j: scrub.i + word.length, dragging: true });
              view.current.dispatch({ changes: { from: scrub.i, to: scrub.j, insert: word }, userEvent: 'input.scrub' });
            }} />
          <b className="mono">{scrub.word}</b>
          <Btn icon="x" aria-label="Cerrar" onClick={() => setScrub(null)} />
        </div>, document.body
      )}
    </div>
  );
}
