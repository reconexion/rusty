// Terminales (xterm) fuera de React: varias pestañas, cada una con su proceso, carpeta y salida.
import '@xterm/xterm/css/xterm.css';
import { backend } from '../services/backend';
import { read, write } from './store';

const ANSI = { 'var(--ok)': 32, 'var(--new)': 31, 'var(--mod)': 33, 'var(--mut)': 90 };
const HELP = `Escribe cualquier comando: cargo run, git status, dir…
  Tab           completar comandos, carpetas y archivos
  ↑ ↓           historial (→ acepta la sugerencia gris)
  Ctrl+C        detener lo que corre        Ctrl+L  limpiar
  Ctrl+J        mostrar u ocultar la terminal
  cd <carpeta>  cambiar de carpeta (cd solo: volver al proyecto)
Haz clic en un error como src/main.rs:12:5 para ir a esa línea.
Mientras algo corre, lo que escribas le llega al programa.`;
const COMMANDS = {
  '': ['cargo', 'git', 'cd', 'clear', 'ayuda', 'dir', 'npm', 'node', 'python', 'rustc', 'rustup'],
  cargo: ['run', 'build', 'check', 'test', 'add', 'remove', 'clean', 'clippy', 'fmt', 'doc', 'update', 'tree', 'new'],
  git: ['status', 'add', 'commit', 'push', 'pull', 'log', 'diff', 'branch', 'switch', 'checkout', 'merge', 'stash', 'clone', 'fetch', 'restore'],
};

let xterm = null, box = null, theme = null, project = '', root = '', nextId = 1, openLink = () => {};
let tabs = [], active = null, history = [], snapshot = { tabs: [], active: 0, project: '' };
const listeners = new Set();
const publish = () => {
  snapshot = { project, active: active?.id, tabs: tabs.map(({ id, title, folder, running }) => ({ id, title, folder, running })) };
  listeners.forEach((f) => f());
};

function create() {
  const tab = { id: nextId++, title: '', folder: '', path: '', running: false, session: null, waiting: [], term: null, fit: null, host: document.createElement('div') };
  tab.host.className = 'consola';
  tabs.push(tab);
  tabs.forEach((t, i) => { t.title = i ? `Local ${i + 1}` : 'Terminal · Local'; });
  open(tab);
  return tab;
}
function open(tab) {
  if (!xterm || !box || tab.term) return;
  const term = new xterm.Terminal({ allowTransparency: true, fontSize: 13, lineHeight: 1.2, scrollback: 10000, cursorInactiveStyle: 'none', ...theme });
  tab.term = term;
  tab.fit = new xterm.FitAddon();
  term.loadAddon(tab.fit);
  // Con el foco en la salida, las teclas llegan directo al programa
  term.onData((d) => tab.session?.write(d));
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown' || !e.ctrlKey) return true;
    if (e.key === 'c' && term.hasSelection()) { copy(tab); return false; }
    return !['j', 'v'].includes(e.key.toLowerCase());
  });
  term.registerLinkProvider({
    provideLinks(y, done) {
      const line = term.buffer.active.getLine(y - 1)?.translateToString(true) ?? '';
      done([...line.matchAll(/((?:[A-Za-z]:)?[\w./\\-]+\.(?:rs|toml|wgsl|jsx?|tsx?|json|md|css|py)):(\d+)(?::\d+)?/g)].map((m) => ({
        text: m[0], range: { start: { x: m.index + 1, y }, end: { x: m.index + m[0].length, y } },
        activate: () => openLink(m[1].replace(/\\/g, '/'), +m[2] - 1, tab.folder),
      })));
    },
  });
  box.append(tab.host);
  tab.host.hidden = tab !== active;
  term.open(tab.host);
  tab.waiting.splice(0).forEach((d) => term.write(d));
}
const put = (tab, data) => (tab.term ? tab.term.write(data) : tab.waiting.push(data));
function print(tab, text, color) {
  const code = ANSI[color];
  put(tab, (code ? `\x1b[${code}m${text}\x1b[0m` : String(text)).replace(/\r?\n/g, '\r\n') + '\r\n');
}
const copy = (tab) => navigator.clipboard.writeText(tab.term.getSelection()).catch(() => {});
const wipe = (tab) => { tab.waiting = []; tab.term?.clear(); if (!tab.running) tab.term?.write('\x1b[2J\x1b[H'); };
function fit() {
  const t = active;
  if (!t?.term || !t.host.offsetParent) return;
  const { rows, cols } = t.term;
  t.fit.fit();
  if (t.term.rows !== rows || t.term.cols !== cols) t.session?.resize(t.term.rows, t.term.cols);
}

/** Mensajes del IDE: salen en la pestaña que se está viendo */
export const log = (text, color) => print(active ?? select(create().id), text, color);

function select(id) {
  active = tabs.find((t) => t.id === id) ?? tabs[0];
  tabs.forEach((t) => { t.host.hidden = t !== active; });
  publish(); fit();
  return active;
}

export const terminals = {
  subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); },
  snapshot: () => snapshot,
  select, fit,
  onLink: (f) => { openLink = f; },
  add: () => select(create().id),
  async close(id) {
    const tab = tabs.find((t) => t.id === id);
    await this.stop(id, true);
    tab.term?.dispose(); tab.host.remove();
    tabs = tabs.filter((t) => t !== tab);
    if (!tabs.length) create();
    tabs.forEach((t, i) => { t.title = i ? `Local ${i + 1}` : 'Terminal · Local'; });
    select(active === tab ? tabs.at(-1).id : active.id);
  },
  clear: () => active && wipe(active),
  /** Otro proyecto: se detiene todo y cada pestaña vuelve a la raíz */
  async reset(name, path) {
    await Promise.all(tabs.map((t) => this.stop(t.id, true)));
    project = name; root = path;
    history = read('historial-terminal', {})[root] ?? [];
    tabs.forEach((t) => { t.folder = ''; t.path = root; });
    publish();
  },

  history: () => history,
  /** Lo más reciente del historial que empieza igual */
  suggestion: (text) => (text ? history.find((h) => h.startsWith(text) && h !== text) ?? '' : ''),
  async complete(text) {
    const words = text.split(/\s+/), last = words.at(-1), head = text.slice(0, text.length - last.length);
    const known = words.length === 1 ? COMMANDS[''] : words.length === 2 ? COMMANDS[words[0]] : null;
    let options = (known ?? []).filter((c) => c.startsWith(last)).map((c) => c + ' ');
    if (!options.length) options = await backend.completePath(active.path || root, last.replace(/["']/g, ''), words[0] === 'cd').catch(() => []);
    if (!options.length) return text;
    let common = options[0];
    for (const o of options) while (!o.toLowerCase().startsWith(common.toLowerCase())) common = common.slice(0, -1);
    if (options.length > 1 && common.length <= last.length) { print(active, options.map((o) => o.trim()).join('   '), 'var(--mut)'); return text; }
    return head + (/\s/.test(common.trim()) ? `"${common}"` : common);
  },

  input: (data) => active?.session?.write(data),
  /** Ctrl+C: primero se le pide al programa; si no hace caso, se cierra */
  async interrupt() {
    const tab = active, session = tab?.session;
    if (!session) return;
    tab.stopped = true;
    session.write('\x03');
    if (!(await Promise.race([session.done, new Promise((r) => setTimeout(r, 1500, 'sigue'))]))) return;
    if (tab.session === session) session.stop();
  },
  async stop(id = active?.id, quiet) {
    const tab = tabs.find((t) => t.id === id), session = tab?.session;
    if (!session) return false;
    tab.stopped = quiet ? 'quiet' : true;
    await session.stop(); await session.done;
    return true;
  },

  /** Ejecuta en la pestaña activa; `fromRoot` busca una pestaña libre y arranca en la raíz. Termina con el proceso. */
  async run(command, { fromRoot = false, onStart } = {}) {
    let tab = active;
    if (fromRoot && tab.running) tab = tabs.find((t) => !t.running) ?? create();
    if (tab !== active) select(tab.id);
    if (tab.session) return tab.session.write(command + '\r');
    if (!command) return;
    if (!fromRoot) {
      history = [command, ...history.filter((h) => h !== command)].slice(0, 200);
      write('historial-terminal', { ...read('historial-terminal', {}), [root]: history });
    }
    if (/^(clear|cls)$/.test(command)) return wipe(tab);
    const folder = fromRoot ? '' : tab.folder;
    print(tab, `\x1b[1m${project}${folder && '/' + folder} $\x1b[22m ${command}`, 'var(--mut)');
    if (command === 'ayuda') return print(tab, HELP);
    const cd = command.match(/^cd(?:\s+(.*))?$/);
    if (cd) {
      try { [tab.path, tab.folder] = await backend.changeFolder(tab.path || root, cd[1] ?? ''); publish(); } catch (e) { print(tab, e.message ?? e, 'var(--new)'); }
      return;
    }
    let finish;
    const done = new Promise((r) => { finish = r; }), start = performance.now();
    tab.running = true; tab.stopped = false;
    // Hasta que el proceso exista se guarda lo que se le mande (Windows pregunta la posición del cursor al arrancar)
    const early = [];
    let stopEarly = false;
    tab.session = { write: (d) => early.push(d), resize() {}, async stop() { stopEarly = true; }, done };
    publish(); onStart?.(tab.id);
    const onEnd = (code) => {
      if (!tab.running) return;
      const time = (performance.now() - start) / 1000, took = time >= 60 ? `${Math.floor(time / 60)} min ${Math.round(time % 60)} s` : `${time.toFixed(1)} s`;
      tab.session = null; tab.running = false;
      // Salir de la pantalla alterna solo si el programa la dejó puesta: si no, el cursor saltaría arriba
      put(tab, '\x1b[0m\x1b[?25h');
      if (tab.term?.buffer.active.type === 'alternate') put(tab, '\x1b[?1049l');
      if (tab.stopped === true) print(tab, `■ Detenido · ${took}`, 'var(--new)');
      else if (code && !tab.stopped) print(tab, `✗ Terminó con código ${code | 0} · ${took}`, 'var(--new)');
      else if (!tab.stopped && time > 2) print(tab, `✓ ${took}`, 'var(--ok)');
      publish(); finish();
    };
    try {
      const { rows = 24, cols = 100 } = tab.term ?? {};
      const live = await backend.runCommand(command, { folder: fromRoot ? root : tab.path || root, rows, cols, onData: (d) => put(tab, d), onEnd });
      if (tab.running) {
        tab.session = { ...live, done };
        for (const d of early) await live.write(d);
        if (stopEarly) live.stop();
      }
    } catch (e) { print(tab, e.message ?? e, 'var(--new)'); tab.stopped = 'quiet'; onEnd(0); }
    return done;
  },

  async mount(element) {
    box = element;
    if (!xterm) {
      const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')]);
      xterm = { Terminal, FitAddon };
    }
    if (!tabs.length) create();
    tabs.forEach((t) => (t.term ? box.append(t.host) : open(t)));
    select(active?.id ?? tabs[0].id);
    this.paint();
  },

  /** Copia los colores y la fuente del tema activo */
  paint() {
    if (!box || !xterm) return;
    const probe = document.createElement('i');
    box.append(probe);
    // Los temas usan color-mix y variables: el lienzo los resuelve a un color simple
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const solid = (name) => {
      probe.style.color = `var(${name})`;
      g.clearRect(0, 0, 1, 1); g.fillStyle = getComputedStyle(probe).color; g.fillRect(0, 0, 1, 1);
      return '#' + [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('');
    };
    const [tx, mut, ok, bad, mod, ac, bg] = ['--tx', '--mut', '--ok', '--new', '--mod', '--ac', '--bg'].map(solid);
    probe.remove();
    theme = {
      fontFamily: `${getComputedStyle(box).getPropertyValue('--fcode').trim() || '"JetBrains Mono"'}, Consolas, monospace`,
      theme: {
        background: '#00000000', foreground: tx, cursor: tx, cursorAccent: bg, selectionBackground: ac + '66',
        black: mut, red: bad, green: ok, yellow: mod, blue: ac, magenta: ac, cyan: ac, white: tx,
        brightBlack: mut, brightRed: bad, brightGreen: ok, brightYellow: mod, brightBlue: ac, brightMagenta: ac, brightCyan: ac, brightWhite: tx,
      },
    };
    tabs.forEach((t) => { if (t.term) Object.assign(t.term.options, theme); });
    fit();
  },
};
