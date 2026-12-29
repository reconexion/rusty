// Versión de navegador (npm run dev sin Tauri): proyecto de ejemplo guardado en localStorage.
import { sampleFiles, sampleTree } from '../data/sampleProject';
import { read, write } from '../lib/store';

const stored = read('proyecto', null);
const disk = stored?.code ?? { ...sampleFiles };
let base = stored?.base ?? { ...sampleFiles };
let tree = stored?.tree ?? sampleTree;
let commits = (stored?.commits ?? [['Primer commit', 1]]).map(([m, n]) => [m, String(n)]);
const persist = () => write('proyecto', { code: disk, tree, base, commits });
const changes = () => [...new Set([...Object.keys(base), ...Object.keys(disk)])]
  .filter((p) => base[p] !== disk[p]).map((p) => [p, !(p in base) ? 'nuevo' : !(p in disk) ? 'borrado' : 'modificado']);
const addToTree = (path) => {
  if (tree.some((t) => t[0] === path)) return;
  const dir = path.split('/').slice(0, -1).join('/'), at = dir ? tree.findIndex((t) => t[0] === dir) + 1 : tree.length;
  tree = [...tree.slice(0, at), [path, dir ? 1 : 0, ''], ...tree.slice(at)];
};
const find = (test) => Object.entries(disk).flatMap(([p, text]) => text.split('\n').map((l, i) => [p, i, test(l)]).filter((x) => x[2] != null));
const onlyDesktop = async () => { throw new Error('Solo funciona en la app de escritorio'); };

export const simulated = {
  real: false,
  pickFolder: async () => '~/Proyectos/mi-juego',
  projectsFolder: async () => '~/Proyectos',
  openProject: async (path) => ({ nombre: path.split('/').pop(), raiz: path, arbol: tree }),
  newProject: async (folder, name) => `${folder}/${name}`,
  clone: async (url, folder, name) => `${folder}/${name}`,

  tree: async () => tree,
  readText: async (p) => { if (p in disk) return disk[p]; throw new Error('No existe ' + p); },
  readBinary: onlyDesktop,
  writeText: async (p, text) => { disk[p] = text; addToTree(p); persist(); },
  createFile: async (p) => { if (p in disk) throw new Error('Ya existe'); disk[p] = ''; addToTree(p); persist(); },
  renameFile: async (a, b) => { if (b in disk) throw new Error('Ya existe'); disk[b] = disk[a]; delete disk[a]; tree = tree.map((t) => (t[0] === a ? [b, t[1], t[2]] : t)); persist(); },
  deleteFile: async (p) => { delete disk[p]; tree = tree.filter((t) => t[0] !== p); persist(); },
  onDiskChange: () => () => {},

  search: async (q) => find((l) => (l.toLowerCase().includes(q.toLowerCase()) ? l.trim() : null)).slice(0, 100),
  todos: async () => find((l) => l.match(/\/\/\s*TODO\b:?\s*(.*)/i)?.[1]),

  gitStatus: async () => ({ esRepo: true, rama: 'main', cambios: changes(), commits }),
  gitDiff: async (p) => {
    const a = (base[p] ?? '').split('\n'), b = (disk[p] ?? '').split('\n');
    let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
    let e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
    return [...a.slice(s, a.length - e).map((l) => ['del', '- ' + l]), ...b.slice(s, b.length - e).map((l) => ['add', '+ ' + l])];
  },
  gitCommit: async (message) => { base = { ...disk }; commits = [[message, String(commits.length + 1)], ...commits]; persist(); },

  // Shell de mentira: solo lo necesario para probar la interfaz en el navegador
  openTerminal({ command, onData, onEnd }) {
    const timers = [], later = (f, ms) => timers.push(setTimeout(f, ms)), prompt = () => onData('PS ~/Proyectos/mi-juego> ');
    const stop = () => { timers.forEach(clearTimeout); onEnd(1); };
    if (command) {
      ['   Compiling motor v0.1.0', '   Compiling juego v0.1.0', '    Finished `dev` profile\r\n     Running `target/debug/juego`'].forEach((l, i) => later(() => onData(l + '\r\n'), 300 + i * 500));
      return { write() {}, resize() {}, stop };
    }
    let line = '';
    const answer = {
      'git status': () => 'En la rama main\r\n' + (changes().map(([p, s]) => `${s}: ${p}`).join('\r\n') || 'nada que confirmar'),
      ls: () => 'Cargo.toml  assets  editor  juego  motor',
    };
    const enter = () => {
      const text = line.trim();
      line = ''; onData('\r\n');
      if (text === 'exit') return onEnd(0);
      if (text) onData((answer[text]?.() ?? 'Comando no incluido en la versión de navegador') + '\r\n');
      prompt();
    };
    later(prompt, 0);
    return {
      write(data) {
        for (const c of data) {
          if (c === '\r') enter();
          else if (c === '\x7f') { if (line) { line = line.slice(0, -1); onData('\b \b'); } }
          else if (c === '\x03') { line = ''; onData('^C\r\n'); prompt(); }
          else if (c === '\x0c') { onData('\x1b[2J\x1b[H'); prompt(); onData(line); }
          else if (c >= ' ') { line += c; onData(c); }
        }
      },
      resize() {}, stop,
    };
  },
  startServer: onlyDesktop,
  buildForDebug: onlyDesktop,
  guardClose: async () => {},
  closeWindow: async () => {},
};
