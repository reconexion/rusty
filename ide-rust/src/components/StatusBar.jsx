import { useEffect, useRef, useState } from 'react';
import { useIde } from '../context';

export function StatusBar() {
  const ide = useIde();
  const [minutes, setMinutes] = useState(0);
  const pause = useRef(0);
  pause.current = ide.personal.pausa;
  useEffect(() => {
    let m = 0;
    const id = setInterval(() => {
      setMinutes(++m);
      if (pause.current > 0 && m % pause.current === 0) ide.setToast(`Llevas ${m} min. Levántate un momento (ᵕ—_—)`);
    }, 60000);
    return () => clearInterval(id);
  }, []);
  return (
    <footer id="status">
      <span id="path">{ide.project}{ide.cur ? ' › ' + ide.cur.split('/').join(' › ') : ''}</span>
      <span className="sp" />
      {ide.isText(ide.cur) && <span id="pos">Lín {ide.cursor.line + 1}, col {ide.cursor.col + 1}</span>}
      <button id="sFocus" className={ide.focus ? 'on' : ''} onClick={ide.toggleFocus}>Enfoque</button>
      <button id="sNote" onClick={() => ide.setModal({ type: 'note' })}>Nota</button>
      <button id="sTodo" onClick={() => ide.openFile('Pendientes')}>Pendientes</button>
      <button id="sHist" onClick={() => ide.openFile('Historial')}>Historial</button>
      <span id="clock">{minutes} min</span>
      <span id="state">{ide.state}</span><span>UTF-8</span><span>Rust</span>
    </footer>
  );
}
