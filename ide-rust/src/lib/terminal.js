// Terminales (xterm) fuera de React. Cada pestaña local es una sesión viva del shell: xterm dibuja y manda
// las teclas; el prompt, el historial, Tab, cd y Ctrl+C son del propio shell.
import '@xterm/xterm/css/xterm.css';
import { backend } from '../services/backend';

const ANSI = { 'var(--ok)': 32, 'var(--new)': 31, 'var(--mod)': 33, 'var(--mut)': 90 };
// Los 16 colores de la terminal de VS Code, para fondo oscuro y claro. El negro debe ser negro: hay programas que lo usan de fondo
const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white', 'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'];
const palette = (colors) => Object.fromEntries(colors.split(' ').map((c, i) => [NAMES[i], '#' + c]));
const DARK = palette('000000 cd3131 0dbc79 e5e510 2472c8 bc3fbc 11a8cd e5e5e5 666666 f14c4c 23d18b f5f543 3b8eea d670d6 29b8db e5e5e5');
const LIGHT = palette('000000 cd3131 107c10 949800 0451a5 bc05bc 0598bc 555555 666666 cd3131 14ce14 b5ba00 0451a5 bc05bc 0598bc a5a5a5');
// Tipos de pestaña, en el orden en que se muestran: shell, Jugar y mensajes del IDE
const KINDS = ['shell', 'task', 'output'];

let xterm = null, box = null, look = null, solidPanel = true, windowsPty, root = '', nextId = 1, fitTimer = 0;
let openLink = () => {}, onEmpty = () => {};
let tabs = [], active = null, snapshot = { tabs: [], active: 0 };
let loaded;
const ready = new Promise((r) => { loaded = r; });
const listeners = new Set();

const ofKind = (kind) => tabs.find((t) => t.kind === kind);
function publish() {
  tabs.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.id - b.id);
  tabs.forEach((t, i) => { t.title = { task: 'Jugar', output: 'Salida' }[t.kind] ?? (i ? `Local ${i + 1}` : 'Terminal · Local'); });
  snapshot = { active: active?.id, tabs: tabs.map(({ id, kind, title, running }) => ({ id, kind, title, running })) };
  listeners.forEach((f) => f());
}

function create(kind) {
  const tab = { id: nextId++, kind, title: '', running: false, session: null, waiting: [], term: null, fit: null, host: document.createElement('div') };
  tab.host.className = 'consola';
  tab.host.hidden = true;
  tabs.push(tab);
  open(tab);
  return tab;
}

function open(tab) {
  if (!xterm || tab.term) return;
  const output = tab.kind === 'output';
  const term = new xterm.Terminal({
    allowTransparency: true, fontSize: 13, lineHeight: 1.2, scrollback: 10000, windowsPty,
    disableStdin: output, cursorBlink: !output, cursorInactiveStyle: output ? 'none' : 'outline', ...look,
  });
  tab.term = term;
  tab.fit = new xterm.FitAddon();
  term.loadAddon(tab.fit);
  term.onData((d) => {
    if (tab.session) tab.session.write(d);
    else if (tab.kind === 'shell' && d === '\r') { term.reset(); start(tab); }
  });
  term.onResize(({ rows, cols }) => tab.session?.resize(rows, cols));
  // false = la tecla no va al shell: la maneja el IDE (Ctrl+J, F5) o el navegador (pegar)
  term.attachCustomKeyEventHandler((e) => {
    if (e.key === 'F5') return false;
    if (e.type !== 'keydown' || !e.ctrlKey || e.altKey) return true;
    const k = e.key.toLowerCase();
    if (k === 'c' && (e.shiftKey || term.hasSelection())) {
      e.preventDefault();
      if (term.hasSelection()) navigator.clipboard.writeText(term.getSelection()).catch(() => {});
      term.clearSelection();
      return false;
    }
    return k !== 'v' && k !== 'j';
  });
  term.registerLinkProvider({
    provideLinks(y, done) {
      const line = term.buffer.active.getLine(y - 1)?.translateToString(true) ?? '';
      done([...line.matchAll(/((?:[A-Za-z]:)?[\w./\\-]+\.(?:rs|toml|wgsl|jsx?|tsx?|json|md|css|py)):(\d+)(?::\d+)?/g)].map((m) => ({
        text: m[0], range: { start: { x: m.index + 1, y }, end: { x: m.index + m[0].length, y } },
        activate: () => openLink(m[1].replace(/\\/g, '/'), +m[2] - 1),
      })));
    },
  });
  box.append(tab.host);
  term.open(tab.host);
  accelerate(tab);
  tab.waiting.splice(0).forEach((d) => term.write(d));
}

/** WebGL llena la celda con bloques y líneas (▛█▙ ─│), sin huecos; si no hay o se pierde, xterm dibuja con HTML.
    Pinta opaco el fondo del texto tenue: en paneles traslúcidos se verían cajas, así que ahí no se usa. */
function accelerate(tab) {
  if (!solidPanel) { tab.gl?.dispose(); tab.gl = null; return; }
  if (tab.gl) return;
  try {
    const gl = new xterm.WebglAddon();
    gl.onContextLoss(() => { gl.dispose(); tab.gl = null; });
    tab.term.loadAddon(gl);
    tab.gl = gl;
  } catch { /* sin WebGL */ }
}

const put = (tab, data) => (tab.term ? tab.term.write(data) : tab.waiting.push(data));
function print(tab, text, color) {
  const code = ANSI[color];
  put(tab, (code ? `\x1b[${code}m${text}\x1b[0m` : String(text)).replace(/\r?\n/g, '\r\n') + '\r\n');
}

/** Abre el proceso de una pestaña: el shell, o `command` si se indica. La promesa termina con él. */
function start(tab, command = null) {
  const begin = performance.now();
  tab.running = true; tab.stopped = false;
  tab.done = new Promise((finish) => {
    tab.session = backend.openTerminal({
      command, folder: root, rows: tab.term.rows, cols: tab.term.cols,
      onData: (d) => { if (tabs.includes(tab)) put(tab, d); },
      onEnd(code, problem) {
        tab.running = false; tab.session = null;
        if (tabs.includes(tab)) ended(tab, code, problem, (performance.now() - begin) / 1000);
        finish();
      },
    });
  });
  publish();
  return tab.done;
}

function ended(tab, code, problem, time) {
  // `exit` cierra la pestaña; si el shell falló o murió al arrancar, se deja ver por qué
  if (tab.kind === 'shell' && !code && !problem && time > 1) return close(tab.id);
  put(tab, '\x1b[0m\x1b[?25h');
  if (tab.term.buffer.active.type === 'alternate') put(tab, '\x1b[?1049l');
  if (problem) print(tab, problem, 'var(--new)');
  if (tab.kind === 'shell') print(tab, `\r\nLa terminal terminó con código ${code | 0}. Enter abre otra.`, 'var(--mut)');
  else {
    const took = time >= 60 ? `${Math.floor(time / 60)} min ${Math.round(time % 60)} s` : `${time.toFixed(1)} s`;
    if (tab.stopped) print(tab, `■ Detenido · ${took}`, 'var(--new)');
    else if (code || problem) print(tab, `✗ Terminó con código ${code | 0} · ${took}`, 'var(--new)');
    else print(tab, `✓ ${took}`, 'var(--ok)');
  }
  publish();
}

function remove(tab) {
  tabs = tabs.filter((t) => t !== tab);
  tab.session?.stop();
  tab.term?.dispose();
  tab.host.remove();
}

function add() {
  const tab = create('shell');
  select(tab.id); // primero visible, para que el shell nazca con el tamaño correcto
  start(tab);
  return tab;
}

function close(id) {
  const at = tabs.findIndex((t) => t.id === id), tab = tabs[at];
  if (!tab) return;
  const focused = tab.host.contains(document.activeElement);
  remove(tab);
  // Sin terminales: se esconde el panel y queda una lista para la próxima vez
  if (tabs.every((t) => t.kind === 'output')) { onEmpty(); add(); }
  else {
    select(tab === active ? tabs[Math.max(0, at - 1)].id : active.id);
    if (focused) active.term?.focus();
  }
}

function fit() {
  if (active?.term && active.host.offsetParent) active.fit.fit();
}

function select(id) {
  const focused = active?.host.contains(document.activeElement);
  active = tabs.find((t) => t.id === id) ?? tabs[0];
  tabs.forEach((t) => { t.host.hidden = t !== active; });
  publish(); fit();
  if (focused) active.term?.focus(); // quien estaba en la terminal sigue en ella (F5)
}

const output = () => ofKind('output') ?? create('output');

/** Mensajes del IDE: van a la pestaña Salida para no ensuciar el shell */
export function log(text, color) {
  print(output(), text, color);
  publish();
}

export const terminals = {
  subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); },
  snapshot: () => snapshot,
  select, add, close,
  onLink: (f) => { openLink = f; },
  onEmpty: (f) => { onEmpty = f; },
  focus: () => active?.term?.focus(),
  showOutput: () => select(output().id),
  /** Al arrastrar el borde llegan muchos cambios: el shell solo recibe el último */
  fitSoon() { clearTimeout(fitTimer); fitTimer = setTimeout(fit, 50); },

  clear() {
    if (!active?.term) return;
    if (active.kind !== 'shell' || !active.session) return active.term.clear();
    // El shell redibuja su prompt con Ctrl+L; aquí solo se borra lo que ya había subido
    active.term.write('\x1b[3J');
    active.session.write('\x0c');
  },

  /** Otro proyecto: se cierra todo y se abre un shell en su raíz */
  async reset(path) {
    await ready;
    root = path;
    tabs.filter((t) => t.kind !== 'output').forEach(remove);
    add();
  },

  /** Jugar: el comando corre en su propia pestaña, sin tocar los shells */
  async run(command) {
    await ready;
    await this.stop();
    const tab = ofKind('task') ?? create('task');
    select(tab.id);
    tab.term.reset();
    print(tab, `> ${command}`, 'var(--mut)');
    await start(tab, command);
  },
  /** Detiene lo que lanzó Jugar */
  async stop() {
    const tab = ofKind('task');
    if (!tab?.session) return;
    tab.stopped = true;
    tab.session.stop();
    await tab.done;
  },

  async mount(element) {
    box = element;
    if (!xterm) {
      const [{ Terminal }, { FitAddon }, { WebglAddon }, system] = await Promise.all([
        import('@xterm/xterm'), import('@xterm/addon-fit'), import('@xterm/addon-webgl'),
        navigator.userAgentData?.getHighEntropyValues(['platformVersion']).catch(() => null),
      ]);
      // ConPTY de Windows 11 (plataforma 13+) reacomoda las líneas al cambiar el ancho; el de Windows 10 no
      if (backend.real) windowsPty = { backend: 'conpty', buildNumber: parseInt(system?.platformVersion) >= 13 ? 22000 : 19045 };
      await this.paint();
      xterm = { Terminal, FitAddon, WebglAddon };
    }
    tabs.forEach((t) => (t.term ? box.append(t.host) : open(t)));
    loaded();
    fit();
  },

  /** Copia los colores y la fuente del tema activo */
  async paint() {
    if (!box) return;
    const probe = document.createElement('i');
    box.append(probe);
    // Los temas usan color-mix y variables: el lienzo los resuelve a un color simple
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const pixel = (color) => {
      g.clearRect(0, 0, 1, 1); g.fillStyle = color; g.fillRect(0, 0, 1, 1);
      return [...g.getImageData(0, 0, 1, 1).data];
    };
    const hex = (rgb) => '#' + rgb.slice(0, 3).map((c) => c.toString(16).padStart(2, '0')).join('');
    const rgb = (name) => { probe.style.color = `var(${name})`; return pixel(getComputedStyle(probe).color); };
    const text = rgb('--tx'), [tx, ac, bg] = [text, rgb('--ac'), rgb('--bg')].map(hex);
    probe.remove();
    const darkText = text[0] * 0.299 + text[1] * 0.587 + text[2] * 0.114 < 128;
    const { backgroundColor, backgroundImage } = getComputedStyle(box.parentElement), panel = pixel(backgroundColor);
    solidPanel = backgroundImage === 'none' && panel[3] > 215;
    look = {
      fontFamily: `${getComputedStyle(box).getPropertyValue('--fcode').trim() || '"JetBrains Mono"'}, Consolas, monospace`,
      theme: {
        background: hex(panel) + '00', foreground: tx, cursor: tx, cursorAccent: bg, selectionBackground: ac + '66',
        ...(darkText ? LIGHT : DARK),
      },
    };
    // xterm mide la letra una sola vez: la fuente tiene que estar cargada antes
    await document.fonts.load(`13px ${look.fontFamily}`).catch(() => {});
    tabs.forEach((t) => { if (t.term) { Object.assign(t.term.options, look); accelerate(t); } });
    fit();
  },
};
