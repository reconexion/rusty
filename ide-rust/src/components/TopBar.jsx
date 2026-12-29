import { LogoDuo } from './LogoDuo';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useIde } from '../context';
import { Btn, Icon } from './Icon';

export function ThemeSelect() {
  const { themes, theme, setTheme } = useIde();
  return (
    <select aria-label="Tema" value={theme} onChange={(e) => setTheme(+e.target.value)}>
      {themes.map(([name], i) => <option key={name} value={i}>{name}</option>)}
    </select>
  );
}

function useMenus() {
  const ide = useIde();
  return {
    Archivo: [['Nuevo archivo', ide.newFile], ['Guardar (Ctrl+S)', ide.save], ['Guardar todo (Ctrl+Shift+S)', ide.saveAll], ['Renombrar', ide.renameFile], ['Borrar', ide.deleteFile], ['Cerrar proyecto', () => ide.setHome(true)]],
    Editar: [['Buscar y reemplazar (Ctrl+F)', () => { if (!ide.isText(ide.cur)) ide.openFile(ide.lastRs); setTimeout(() => dispatchEvent(new Event('ide:find'))); }], ['Buscar en todo (Shift Shift)', () => ide.setModal({ type: 'search' })], ['Snippets', () => ide.openFile('Snippets')]],
    Ver: [['Árbol del proyecto', () => ide.setShowTree(!ide.showTree)], ['Terminal', () => ide.setShowBottom(!ide.showBottom)], ['Editor de escena 2D y 3D', () => ide.openFile('Escena')], ['Editor de isla', () => ide.openFile('Isla')], ['Modo enfoque', ide.toggleFocus], ['Pendientes (TODO)', () => ide.openFile('Pendientes')], ['Cápsula del tiempo', () => ide.openFile('Historial')], ['¿Dónde me quedé?', () => ide.setModal({ type: 'note' })], ['Ajustes', () => ide.openFile('Ajustes')]],
    Ejecutar: [['Jugar (F5)', ide.play], ['Depurar', ide.debugStart], ['Detener', ide.stop]],
    Git: [['Cambios y commit', () => ide.openFile('Git')]],
    Ayuda: [['Atajos', () => ide.setModal({ type: 'help' })]],
  };
}

export function TopBar() {
  const { project, git, setHome, play, stop } = useIde();
  const menus = useMenus();
  const [menu, setMenu] = useState(null);
  useEffect(() => {
    const close = () => setMenu(null);
    addEventListener('click', close);
    return () => removeEventListener('click', close);
  }, []);
  return (
    <div id="top">
      <LogoDuo />
      <button id="proj" title="Cambiar de proyecto" onClick={() => setHome(true)}><b>{project}</b></button>
      <span className="hi" data-i="git-branch" style={{ color: 'var(--mut)' }}><Icon name="git-branch" />{git.rama || 'sin Git'}</span>
      <nav id="menubar">
        {Object.keys(menus).map((k) => (
          <button key={k} onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setMenu({ k, left: r.left, top: r.bottom + 4 }); }}>{k}</button>
        ))}
      </nav>
      <span className="sp" />
      <span style={{ color: 'var(--mut)' }}>juego</span>
      <Btn id="play" icon="play" style={{ color: 'var(--ok)' }} onClick={play}>Jugar</Btn>
      <Btn id="stop" icon="square" style={{ color: 'var(--new)' }} onClick={stop}>Detener</Btn>
      {menu && createPortal(
        <div id="menu" style={{ left: menu.left, top: menu.top }}>
          {menus[menu.k].map(([label, fn]) => <button key={label} onClick={() => { setMenu(null); fn(); }}>{label}</button>)}
        </div>, document.body
      )}
    </div>
  );
}
