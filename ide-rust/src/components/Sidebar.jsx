import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useIde } from '../context';
import { Btn } from './Icon';

export function Sidebar() {
  const ide = useIde();
  const [tip, setTip] = useState(null);
  const items = [
    ['bHome', 'house', 'Inicio', () => ide.setHome(true)],
    ['bTree', 'folder-tree', 'Proyecto', () => ide.setShowTree(!ide.showTree), ide.showTree],
    ['bGit', 'git-branch', 'Git', () => ide.openFile('Git')],
    ['bScene', 'box', 'Editor de escena 2D y 3D', () => ide.openFile('Escena')],
    ['bMap', 'tree-palm', 'Editor de isla', () => ide.openFile('Isla')],
    ['bGame', 'gamepad-2', 'Vista del juego', () => ide.openFile('Juego')],
    ['bSnip', 'braces', 'Snippets', () => ide.openFile('Snippets')],
    ['bSet', 'settings', 'Ajustes', () => ide.openFile('Ajustes')],
    ['bTerm', 'square-terminal', 'Terminal', () => ide.setShowBottom(!ide.showBottom), ide.showBottom],
  ];
  return (
    <div id="side">
      {items.map(([id, icon, label, fn, on]) => (
        <Btn key={id} id={id} icon={icon} aria-label={label} className={on ? 'on' : ''} onClick={fn}
          onMouseEnter={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ label, left: r.right + 10, top: r.top + r.height / 2 - 14 }); }}
          onMouseLeave={() => setTip(null)} />
      ))}
      {tip && createPortal(<div id="tip" style={{ left: tip.left, top: tip.top }}>{tip.label}</div>, document.body)}
    </div>
  );
}
