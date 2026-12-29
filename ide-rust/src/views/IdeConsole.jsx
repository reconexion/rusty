import { useEffect, useRef, useState } from 'react';
import { useIde } from '../context';
import { FONTS, PERSONAL_DEFAULTS } from '../useAppearance';

// Consola del propio IDE: lo controla con comandos (no ejecuta cargo ni toca el sistema).
const VIEWS = { escena: 'Escena', isla: 'Isla', juego: 'Juego', git: 'Git', snippets: 'Snippets', pendientes: 'Pendientes', historial: 'Historial' };
const COMMANDS = ['ayuda', 'info', 'temas', 'tema', 'fuente', 'fuentecodigo', 'tam', 'animaciones', 'abrir', 'archivos', 'arbol', 'terminal', 'enfoque', 'guardar', 'restablecer', 'limpiar'];
const HELP = `ayuda                    esta lista
info                     datos del IDE
temas                    lista de temas
tema <nombre>            cambia el tema
fuente <nombre>          fuente de la interfaz
fuentecodigo <nombre>    fuente del código
tam <11-22>              tamaño del código
animaciones on|off       animaciones
abrir <vista|archivo>    escena, isla, juego, git, snippets, pendientes, historial o un archivo
archivos                 archivos del proyecto
arbol on|off             árbol del proyecto
terminal on|off          terminal del proyecto
enfoque                  activa o quita el modo enfoque
guardar                  guarda todo
restablecer              personalización de fábrica
limpiar                  limpia esta consola`;

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Se conserva aunque cambies de pestaña
let memory = { lines: ['Consola del IDE. Escribe ayuda.'], history: [] };

export function IdeConsole() {
  const ide = useIde();
  const [lines, setLines] = useState(memory.lines);
  const [text, setText] = useState('');
  const [back, setBack] = useState(0);
  const box = useRef(null);
  useEffect(() => { memory.lines = lines; box.current.scrollTop = 1e9; }, [lines]);

  const onOff = (arg, apply) => {
    if (arg !== 'on' && arg !== 'off') return 'Usa on u off';
    apply(arg === 'on');
    return 'Listo';
  };
  const font = (key, arg) => {
    const found = FONTS[key].find((f) => plain(f) === plain(arg));
    if (!found) return 'Opciones: ' + FONTS[key].join(', ');
    ide.setFonts({ ...ide.fonts, [key]: found });
    return 'Fuente: ' + found;
  };

  const paths = ide.tree.filter((t) => t[2] !== 'd').map((t) => t[0]);
  const execute = (command, arg) => {
    switch (command) {
      case 'ayuda': return HELP;
      case 'info': return `Rusty\nProyecto: ${ide.project}\nTema: ${ide.themes[ide.theme][0]}\nCarpeta: ${ide.root}\nArchivos: ${paths.length}\nProblemas: ${ide.problemList.length}\nSin guardar: ${ide.dirty.length}`;
      case 'temas': return ide.themes.map((t) => t[0]).join(' · ');
      case 'tema': {
        const exact = ide.themes.findIndex((t) => plain(t[0]) === plain(arg));
        const i = exact >= 0 ? exact : ide.themes.findIndex((t) => arg && plain(t[0]).startsWith(plain(arg)));
        if (i < 0) return 'No existe ese tema. Escribe: temas';
        ide.setTheme(i);
        return 'Tema: ' + ide.themes[i][0];
      }
      case 'fuente': return font('fui', arg);
      case 'fuentecodigo': return font('fcode', arg);
      case 'tam': {
        const n = +arg;
        if (!(n >= 11 && n <= 22)) return 'Usa un número de 11 a 22';
        ide.setFonts({ ...ide.fonts, fs: n });
        return 'Tamaño: ' + n + ' px';
      }
      case 'animaciones': return onOff(arg, (on) => ide.setAnim({ ...ide.anim, on }));
      case 'arbol': return onOff(arg, ide.setShowTree);
      case 'terminal': return onOff(arg, ide.setShowBottom);
      case 'abrir': {
        const path = VIEWS[plain(arg)] || paths.find((p) => p === arg || p.split('/').pop() === arg);
        if (!path) return 'No encontré «' + arg + '»';
        ide.openFile(path);
        return 'Abriendo ' + path;
      }
      case 'archivos': return paths.slice(0, 500).join('\n');
      case 'enfoque': ide.toggleFocus(); return 'Modo enfoque cambiado';
      case 'guardar': ide.saveAll(); return 'Todo guardado';
      case 'restablecer': ide.setPersonal(PERSONAL_DEFAULTS); ide.setBgImage(null); return 'Personalización restablecida';
      default: return 'Comando desconocido. Escribe: ayuda';
    }
  };

  const submit = () => {
    const input = text.trim();
    if (!input) return;
    memory.history.unshift(input);
    setText(''); setBack(0);
    const [command, ...rest] = input.split(/\s+/);
    if (plain(command) === 'limpiar') return setLines([]);
    const answer = execute(plain(command), rest.join(' '));
    memory.lines = [...memory.lines, 'ide> ' + input, answer].slice(-200);
    setLines(memory.lines);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter') submit();
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const n = Math.max(0, Math.min(memory.history.length, back + (e.key === 'ArrowUp' ? 1 : -1)));
      setBack(n); setText(n ? memory.history[n - 1] : '');
    } else if (e.key === 'Tab' && text) {
      const match = COMMANDS.find((c) => c.startsWith(plain(text)));
      if (match) { e.preventDefault(); setText(match + ' '); }
    }
  };

  return (
    <>
      <h3>Consola del IDE</h3>
      <div className="ide-console mono">
        <div className="out" ref={box} aria-live="polite">{lines.map((l, i) => <div key={i} className={l.startsWith('ide> ') ? 'cmd' : ''}>{l}</div>)}</div>
        <div className="in">
          <span>ide&gt;</span>
          <input aria-label="Comando del IDE" spellCheck={false} autoComplete="off" placeholder="ayuda" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} />
        </div>
      </div>
    </>
  );
}
