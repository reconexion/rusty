import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IdeContext } from './context';
import { backend } from './services/backend';
import { problems } from './lib/rust';
import { read, useStored, write } from './lib/store';
import { log as print, terminals } from './lib/terminal';
import { RustAnalyzer } from './lib/lsp';
import { Debug } from './lib/dap';
import { flushEditor } from './lib/editorState';
import { THEMES } from './data/themes';
import { Splash } from './components/Splash';
import { Welcome } from './components/Welcome';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { FileTree } from './components/FileTree';
import { Center, VIEWS } from './components/Center';
import { Terminal } from './components/Terminal';
import { StatusBar } from './components/StatusBar';
import { Modal, Toast, Debugger } from './components/Overlays';
import { ModelViewer } from './components/ModelViewer';
import { Aquarium } from './components/Aquarium';
import { useFileActions } from './useFileActions';
import { useAppearance } from './useAppearance';

const NO_GIT = { esRepo: false, rama: '', cambios: [], commits: [] };
const isBinary = (p) => /\.(glb|gltf|png|jpe?g|webp|gif|bmp|ico)$/i.test(p);
const message = (e) => (typeof e === 'string' ? e : e?.message || String(e));

export default function App() {
  const [booting, setBooting] = useState(true);
  const [home, setHome] = useState(true);
  const [project, setProject] = useState('');
  const [root, setRoot] = useState(null);

  // Archivos: `files` y `saved` solo tienen los que se han abierto; el resto espera en el disco
  const [files, setFiles] = useState({});
  const [saved, setSaved] = useState({});
  const [tree, setTree] = useState([]);
  const [git, setGit] = useState(NO_GIT);
  const [open, setOpen] = useState([]);
  const [cur, setCur] = useState();
  const [lastRs, setLastRs] = useState(null);
  const [jump, setJump] = useState(null);
  const [breakpoints, setBreakpoints] = useState({});

  // Interfaz
  const [showTree, setShowTree] = useState(true);
  const [showBottom, setShowBottom] = useState(true);
  const [panel, setPanel] = useState('term');
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const [floating, setFloating] = useState(null);
  const [debug, setDebug] = useState(null);
  const [focus, setFocus] = useState(false);
  const [cursor, setCursor] = useState({ line: 0, col: 0 });
  const [allCapsules, setAllCapsules] = useStored('capsula', []);
  const [snippets, setSnippets] = useStored('snippets', [
    { n: 'Función', c: 'fn nombre() {\n    \n}' },
    { n: 'Estructura', c: 'struct Auto {\n    velocidad: f32,\n}' },
    { n: 'Tecla', c: 'if m.tecla("E") {\n    // acción\n}' },
  ]);
  const [seed, setSeedText] = useState('gael-2012');

  // Los mensajes quedan en la pestaña Salida; los errores además avisan, porque Salida puede no estar a la vista
  const log = (text, color) => { print(text, color); if (color === 'var(--new)') setToast(text); };
  const fail = (e) => log(message(e), 'var(--new)');

  // Terminal, rust-analyzer y depurador
  const [state, setState] = useState('Listo');
  const [running, setRunning] = useState(false);
  const [server, setServer] = useState('');
  const [diagnostics, setDiagnostics] = useState({});
  const playing = useRef(0), lsp = useRef(null), debugger_ = useRef(null);

  const appearance = useAppearance(THEMES);

  // Copia siempre al día para lo que ocurre fuera del dibujo de React
  const now = useRef({});
  Object.assign(now.current, { files, saved, tree, root, open, cur, git });
  const update = (key, setter) => (fn) => setter(() => (now.current[key] = fn(now.current[key])));
  const changeFiles = update('files', setFiles), changeSaved = update('saved', setSaved);
  const load = (p, text) => { changeFiles((f) => ({ ...f, [p]: text })); changeSaved((s) => ({ ...s, [p]: text })); };
  const forget = (p) => { const drop = ({ [p]: _, ...rest }) => rest; changeFiles(drop); changeSaved(drop); };

  useEffect(() => { document.body.classList.toggle('run', running); }, [running]);
  useEffect(() => { lsp.current?.sync(files); }, [files]);

  const isText = useCallback((p) => !!p && p in files, [files]);
  const dirty = useMemo(() => Object.keys(files).filter((p) => files[p] !== saved[p]), [files, saved]);
  const base = useMemo(() => new Map(git.cambios), [git]);
  const problemList = useMemo(() => {
    if (!lsp.current?.ready) return Object.keys(files).flatMap((p) => problems(p, files[p]).map(([i, m]) => [p, i, m, 1]));
    const seen = new Set();
    return Object.entries(diagnostics).flatMap(([p, list]) => list.filter((d) => d.severity <= 2).map((d) => [p, d.range.start.line, d.message.split('\n')[0], d.severity]))
      .filter((x) => !seen.has(x.join()) && seen.add(x.join())).sort((a, b) => a[3] - b[3]);
  }, [files, diagnostics, server]);

  // ---------- Disco y Git ----------
  const refreshGit = useCallback(() => backend.gitStatus().then(setGit, () => setGit(NO_GIT)), []);
  const refreshTree = useCallback(async () => {
    const next = await backend.tree();
    setTree((t) => (t.length === next.length && t.every((x, i) => x[0] === next[i][0]) ? t : next));
  }, []);

  useEffect(() => (root ? backend.onDiskChange(async (paths) => {
    refreshGit();
    if (paths.every((p) => p.startsWith('.git/'))) return;
    refreshTree().catch(fail);
    for (const p of paths.filter((x) => x in now.current.files)) {
      const disk = await backend.readText(p).catch(() => null);
      const { files: f, saved: s } = now.current;
      if (disk === null || !(p in f) || disk === s[p]) continue;
      if (f[p] === s[p]) load(p, disk);
      else setToast(`${p} cambió en el disco y tienes cambios sin guardar`);
    }
  }) : undefined), [root]);

  const openFile = async (p) => {
    if (!p) return;
    if (!(p in VIEWS) && !isBinary(p) && !(p in now.current.files)) {
      try { load(p, await backend.readText(p)); } catch (e) { return setToast(`No pude abrir ${p}: ${message(e)}`); }
    }
    setOpen((o) => (o.includes(p) ? o : [...o, p]));
    setCur(p);
    if (p.endsWith('.rs')) setLastRs(p);
    if (p.endsWith('.glb')) setFloating(null);
  };
  const dropTab = (p) => {
    const rest = now.current.open.filter((x) => x !== p);
    setOpen(rest);
    if (now.current.cur === p) setCur(rest.at(-1));
    if (p in now.current.files) forget(p);
  };
  const closeTab = (p) => {
    flushEditor();
    const { files: f, saved: s } = now.current;
    if (p in f && f[p] !== s[p]) return setModal({ type: 'unsaved', name: p, save: () => saveFile(p), then: () => dropTab(p) });
    dropTab(p);
  };
  const goLine = async (path, line) => { await openFile(path); setJump({ path, line, at: Date.now() }); };

  const setContent = (p, text) => changeFiles((f) => (f[p] === text ? f : { ...f, [p]: text }));

  // Cápsula del tiempo: hasta 30 versiones por proyecto
  const capsule = useMemo(() => allCapsules.filter((c) => c.r === root), [allCapsules, root]);
  const keepVersion = (p, text) => setAllCapsules((all) => {
    const mine = [{ r: root, p, c: text, t: Date.now() }, ...all.filter((c) => c.r === root)].slice(0, 30);
    return [...mine, ...all.filter((c) => c.r !== root)].slice(0, 120);
  });

  const saveFile = async (p) => {
    const text = now.current.files[p], before = now.current.saved[p];
    if (text === before) return true;
    try { await backend.writeText(p, text); } catch (e) { fail(`No se pudo guardar ${p}: ${message(e)}`); return false; }
    if (before) keepVersion(p, before);
    changeSaved((s) => ({ ...s, [p]: text }));
    lsp.current?.saved(p);
    return true;
  };
  const save = async () => {
    flushEditor();
    if (!(cur in now.current.files)) return;
    if (await saveFile(cur)) { log('Guardado: ' + cur.split('/').pop(), 'var(--ok)'); refreshGit(); }
  };
  const saveAll = async (quiet) => {
    flushEditor();
    const { files: f, saved: s } = now.current;
    const pending = Object.keys(f).filter((p) => f[p] !== s[p]);
    const ok = (await Promise.all(pending.map(saveFile))).every(Boolean);
    if (ok && quiet !== true) log('Todo guardado', 'var(--ok)');
    if (pending.length) refreshGit();
    return ok;
  };
  const writeFile = async (p, text) => {
    try { await backend.writeText(p, text); load(p, text); await refreshTree(); refreshGit(); return true; } catch (e) { fail(e); return false; }
  };
  const commit = async (text) => {
    if (!(await saveAll(true))) return false;
    try { await backend.gitCommit(text); log('Commit: ' + text, 'var(--ok)'); await refreshGit(); return true; } catch (e) { fail(e); return false; }
  };

  // ---------- Jugar y Detener ----------
  const gamePackage = tree.some((t) => t[0] === 'juego/Cargo.toml') ? 'juego' : null;
  const hasCargo = tree.some((t) => t[0] === 'Cargo.toml');
  const play = async () => {
    setShowBottom(true); setPanel('term');
    if (!hasCargo) return log('Esta carpeta no tiene Cargo.toml, así que no hay nada que ejecutar', 'var(--new)');
    if (!(await saveAll(true))) return;
    const turn = ++playing.current;
    await terminals.stop();
    if (!backend.real) openFile('Juego');
    setRunning(true); setState('Juego en marcha');
    await terminals.run(gamePackage ? 'cargo run -p juego' : 'cargo run');
    if (turn !== playing.current) return; // ya se lanzó otra vez
    setRunning(false); setState('Listo');
  };
  const stop = async () => {
    debugger_.current?.end();
    await terminals.stop();
  };

  // ---------- Depurador ----------
  const debugStart = async () => {
    const points = Object.fromEntries(Object.entries(breakpoints).filter(([, l]) => l.size).map(([p, l]) => [p, [...l].sort((a, b) => a - b)]));
    setShowBottom(true); setPanel('term'); terminals.showOutput();
    if (!Object.keys(points).length) return log('Haz clic en un número de línea para poner un punto de interrupción', 'var(--new)');
    if (!backend.real) return log('El depurador funciona en la app de escritorio', 'var(--new)');
    if (debugger_.current) return;
    if (!(await saveAll(true))) return;
    playing.current++;
    await terminals.stop();
    const d = new Debug(root, {
      onOutput: (t) => log(t, 'var(--mut)'),
      onStop: (at) => { setDebug(at); setState('Pausado'); goLine(at.p, at.i); },
      onEnd: () => { debugger_.current = null; setDebug(null); setState('Listo'); setRunning(false); log('Depuración terminada', 'var(--mut)'); },
    });
    debugger_.current = d;
    setRunning(true); setState('Compilando…');
    try {
      const program = await backend.buildForDebug(gamePackage, (l) => log(l));
      if (d.ended) return;
      setState('Depurando');
      await d.start(program, points);
    } catch (e) { fail(e); d.end(); }
  };
  const debugStep = (order) => { setDebug(null); setState('Depurando'); debugger_.current?.resume(order); };
  const debugChildren = (ref) => debugger_.current?.children(ref) ?? Promise.resolve([]);
  const setBreakpointLines = (p, lines) => setBreakpoints((b) => ({ ...b, [p]: lines }));
  const toggleBreakpoint = (p, i) => setBreakpoints((b) => {
    const lines = new Set(b[p]);
    lines.has(i) ? lines.delete(i) : lines.add(i);
    return { ...b, [p]: lines };
  });
  const toggleFocus = () => { if (!focus && !isText(cur)) openFile(lastRs); setFocus(!focus); };

  // ---------- Isla: la semilla vive en assets/isla.txt para que el motor la lea ----------
  const seedTimer = useRef(0);
  const setSeed = (text) => {
    setSeedText(text);
    clearTimeout(seedTimer.current);
    if (tree.some((t) => t[0] === 'assets/isla.txt')) seedTimer.current = setTimeout(() => backend.writeText('assets/isla.txt', text + '\n').catch(fail), 400);
  };

  // ---------- Proyecto ----------
  const loadProject = async (path) => {
    debugger_.current?.end();
    lsp.current?.close(); lsp.current = null;
    const p = await backend.openProject(path);
    changeFiles(() => ({})); changeSaved(() => ({}));
    setDiagnostics({}); setServer(''); setBreakpoints({}); setJump(null); setFloating(null); setGit(NO_GIT);
    await terminals.reset(p.raiz);
    setProject(p.nombre); setRoot(p.raiz); setTree(p.arbol); setOpen([]); setCur(undefined);
    now.current.root = p.raiz;
    const paths = p.arbol.filter((t) => t[2] !== 'd').map((t) => t[0]), known = new Set([...paths, ...Object.keys(VIEWS)]);
    const main = ['juego/src/main.rs', 'src/main.rs', 'src/lib.rs'].find((x) => known.has(x)) ?? paths.find((x) => x.endsWith('.rs')) ?? null;
    setLastRs(main);
    const last = read('sesiones', {})[p.raiz];
    const tabs = (last?.open ?? [main]).filter((x) => known.has(x));
    for (const t of tabs) await openFile(t);
    if (known.has(last?.cur)) await openFile(last.cur);
    if (known.has('assets/isla.txt')) backend.readText('assets/isla.txt').then((t) => setSeedText(t.trim() || 'gael-2012'), () => {});
    refreshGit();
    if (backend.real && paths.some((x) => x.endsWith('Cargo.toml'))) {
      const ra = new RustAnalyzer(p.raiz, { onDiagnostics: (f, list) => setDiagnostics((d) => ({ ...d, [f]: list })), onStatus: setServer });
      lsp.current = ra;
      ra.sync(now.current.files);
      ra.start().catch((e) => { if (!ra.closed) { setServer('rust-analyzer no disponible'); fail(e); } });
    }
    return p;
  };
  // Pregunta antes de perder cambios sin guardar
  const guard = (then) => {
    flushEditor();
    const { files: f, saved: s } = now.current;
    if (Object.keys(f).every((p) => f[p] === s[p])) return then();
    setModal({ type: 'unsaved', name: 'el proyecto', save: () => saveAll(true), then });
  };
  const openProject = (path) => new Promise((resolve, reject) => guard(() => loadProject(path).then((p) => {
    setHome(false);
    const note = read('notas', {})[p.nombre];
    if (note) setToast('Te quedaste en: ' + note);
    resolve(p);
  }, reject)));

  useEffect(() => { if (root) write('sesiones', { ...read('sesiones', {}), [root]: { open, cur } }); }, [root, open, cur]);

  const guardRef = useRef(guard);
  guardRef.current = guard;
  useEffect(() => {
    // true: se cierra ya. Si hay cambios, sale el aviso y su botón cierra la ventana después
    const off = backend.guardClose(() => {
      let now = true, close = false;
      guardRef.current(() => { if (now) close = true; else backend.closeWindow(); });
      now = false;
      return close;
    });
    return () => { off.then((f) => f?.()); };
  }, []);

  const fileActions = useFileActions({ cur, isText, dropTab, openFile, setModal, log, fail, refreshTree, refreshGit, saveFile, keepVersion, now });
  const resolveAsset = (path) => tree.find((t) => t[2] !== 'd' && (t[0] === path || t[0].endsWith('/' + path)))?.[0];

  // Rutas que aparecen en la terminal: absolutas, desde la raíz o desde la carpeta donde esté el shell
  const resolvePath = (path) => {
    const base = root.replace(/\\/g, '/') + '/', rel = path.toLowerCase().startsWith(base.toLowerCase()) ? path.slice(base.length) : path.replace(/^\.\//, '');
    return tree.some((t) => t[0] === rel) ? rel : resolveAsset(rel);
  };

  const ide = {
    ...appearance, ...fileActions,
    real: backend.real, project, root, openProject, home, setHome, writeFile, resolveAsset,
    files, setContent, saved, dirty, tree, base, git, changes: git.cambios, commits: git.commits, commit,
    open, cur, lastRs, openFile, closeTab, goLine, jump, isText,
    save, saveAll, breakpoints, toggleBreakpoint, setBreakpointLines,
    showTree, setShowTree, showBottom, setShowBottom, panel, setPanel,
    modal, setModal, toast, setToast, floating, setFloating,
    debug, debugStart, debugStep, debugChildren, focus, toggleFocus, cursor, setCursor,
    capsule, snippets, setSnippets, seed, setSeed,
    log, state, running, play, stop, resolvePath, problemList, diagnostics, server, lsp,
  };

  // Atajos globales
  const ideRef = useRef(ide);
  ideRef.current = ide;
  useEffect(() => {
    let lastShift = 0;
    const onKey = (e) => {
      const i = ideRef.current, k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && k === 's') { e.preventDefault(); if (e.shiftKey) i.saveAll(); else i.save(); }
      else if (ctrl && k === 'f') { e.preventDefault(); if (!i.isText(i.cur)) i.openFile(i.lastRs); setTimeout(() => dispatchEvent(new Event('ide:find'))); }
      else if (ctrl && k === 'j') {
        e.preventDefault();
        const hide = i.showBottom && !!document.activeElement?.closest('#term');
        i.setShowBottom(!hide); i.setPanel('term');
        if (!hide) setTimeout(() => dispatchEvent(new Event('ide:terminal')));
      }
      else if (e.key === 'F5' || (ctrl && k === 'r')) { e.preventDefault(); if (!i.home && e.key === 'F5') i.play(); }
      else if (e.key === 'Escape') i.setModal(null);
      // En la terminal no: escribir dos símbolos seguidos con Shift abriría el buscador
      if (e.key === 'Shift' && !e.repeat && !e.target.closest?.('#term')) {
        const time = Date.now();
        if (time - lastShift < 350 && !i.home) { i.setModal({ type: 'search' }); lastShift = 0; } else lastShift = time;
      } else lastShift = 0;
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return (
    <IdeContext.Provider value={ide}>
      {booting && <Splash onDone={() => setBooting(false)} />}
      <Aquarium />
      {home && <Welcome />}
      <div id="app">
        <TopBar />
        <Sidebar />
        <FileTree />
        <Center />
        <Terminal />
        <StatusBar />
      </div>
      <Modal />
      <Toast />
      <Debugger />
      {floating && <ModelViewer {...floating} onClose={() => setFloating(null)} />}
    </IdeContext.Provider>
  );
}
