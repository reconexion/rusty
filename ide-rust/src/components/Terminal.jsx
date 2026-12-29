import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useIde } from '../context';
import { Btn, fileName } from './Icon';
import { terminals } from '../lib/terminal';

export function Terminal() {
  const { panel, setPanel, problemList, goLine, resolvePath, showBottom, theme, fonts, personal, setPersonal, server } = useIde();
  const { tabs, active, project } = useSyncExternalStore(terminals.subscribe, terminals.snapshot);
  const [command, setCommand] = useState('');
  const box = useRef(null), input = useRef(null), back = useRef(0);
  const tab = tabs.find((t) => t.id === active), running = !!tab?.running;
  const ghost = running ? '' : terminals.suggestion(command);

  useEffect(() => {
    terminals.mount(box.current);
    const observer = new ResizeObserver(() => terminals.fit());
    observer.observe(box.current);
    const focus = () => input.current?.focus();
    addEventListener('ide:terminal', focus);
    return () => { observer.disconnect(); removeEventListener('ide:terminal', focus); };
  }, []);
  // Espera a que el tema nuevo esté aplicado antes de copiar sus colores
  useEffect(() => { const id = requestAnimationFrame(() => terminals.paint()); return () => cancelAnimationFrame(id); }, [theme, fonts, personal]);
  terminals.onLink((path, line, folder) => { const p = resolvePath(path, folder); if (p) goLine(p, line); });

  const onKeyDown = async (e) => {
    const { key, ctrlKey, target } = e, k = key.toLowerCase(), atEnd = target.selectionStart === command.length;
    if (key === 'Enter') {
      if (!command.trim() && !running) return;
      back.current = 0;
      terminals.run(running ? command : command.trim()); setCommand('');
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      e.preventDefault();
      const list = terminals.history();
      back.current = Math.max(0, Math.min(list.length, back.current + (key === 'ArrowUp' ? 1 : -1)));
      setCommand(back.current ? list[back.current - 1] : '');
    } else if ((key === 'ArrowRight' || key === 'End') && ghost && atEnd) { e.preventDefault(); setCommand(ghost); }
    else if (key === 'Tab' && !e.shiftKey && command && !running) { e.preventDefault(); setCommand(await terminals.complete(command)); }
    else if (ctrlKey && k === 'c' && target.selectionStart === target.selectionEnd) { e.preventDefault(); if (running) terminals.interrupt(); else setCommand(''); }
    else if (ctrlKey && k === 'l') { e.preventDefault(); terminals.clear(); }
  };

  // Arrastrar el borde de arriba cambia el alto
  const resize = (e) => {
    const from = e.clientY, th = personal.th, handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = (m) => setPersonal((p) => ({ ...p, th: Math.round(Math.max(110, Math.min(innerHeight * 0.7, th + from - m.clientY))) }));
    handle.onpointerup = () => { handle.onpointermove = null; };
  };
  const show = (id) => { setPanel('term'); terminals.select(id); setTimeout(() => input.current?.focus()); };

  return (
    <section id="bottom" style={showBottom ? undefined : { display: 'none' }}>
      <div className="asa" title="Arrastra para cambiar el alto" onPointerDown={resize} />
      <div className="ph">
        <span className="row pestanas">
          {tabs.map((t, i) => (
            <span key={t.id} className={`terminal-tab${panel === 'term' && t.id === active ? ' on' : ''}`}>
              <button id={i ? undefined : 'tabTerm'} className={panel === 'term' && t.id === active ? 'on' : ''} onClick={() => show(t.id)}>{t.running && <i className="vivo" />}{t.title}</button>
              {tabs.length > 1 && <Btn icon="x" aria-label={`Cerrar ${t.title}`} onClick={() => terminals.close(t.id)} />}
            </span>
          ))}
          <Btn icon="plus" id="termNueva" title="Nueva terminal" aria-label="Nueva terminal" onClick={() => show(terminals.add().id)} />
          <button id="tabProb" className={panel === 'probs' ? 'on' : ''} onClick={() => setPanel('probs')}>Problemas ({problemList.length})</button>
        </span>
        <span className="row acciones">
          <span className="servidor">{server}</span>
          {running && <Btn icon="square" id="termParar" title="Detener (Ctrl+C)" aria-label="Detener comando" onClick={() => terminals.interrupt()} />}
          <Btn icon="trash-2" title="Limpiar (Ctrl+L)" aria-label="Limpiar terminal" onClick={() => terminals.clear()} />
        </span>
      </div>
      <div id="term" ref={box} hidden={panel !== 'term'} />
      <div id="prompt" className="mono" hidden={panel !== 'term'}>
        <span style={{ color: 'var(--ok)' }}>{running ? '›' : `${project}${tab?.folder ? '/' + tab.folder : ''} $`}</span>
        <span className="linea">
          {ghost && <span className="fantasma" aria-hidden="true"><i>{command}</i>{ghost.slice(command.length)}</span>}
          <input id="cmd" ref={input} aria-label="Comando" placeholder={running ? 'escríbele al programa · Ctrl+C lo detiene' : 'escribe: ayuda'} spellCheck={false} autoComplete="off" value={command}
            onChange={(e) => { back.current = 0; setCommand(e.target.value); }} onKeyDown={onKeyDown} />
        </span>
      </div>
      {panel === 'probs' && (
        <div id="probs">
          {!problemList.length && <div>Sin problemas (◠‿◠)</div>}
          {problemList.map(([p, i, message, level]) => (
            <button key={p + i + message} style={level === 2 ? { color: 'var(--mod)' } : undefined} onClick={() => goLine(p, i)}>● {fileName(p)}:{i + 1}  {message}</button>
          ))}
        </div>
      )}
    </section>
  );
}
