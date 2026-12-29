import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useIde } from '../context';
import { Btn, fileName } from './Icon';
import { terminals } from '../lib/terminal';

export function Terminal() {
  const { panel, setPanel, problemList, goLine, resolvePath, showBottom, setShowBottom, theme, fonts, personal, setPersonal, server, stop } = useIde();
  const { tabs, active } = useSyncExternalStore(terminals.subscribe, terminals.snapshot);
  const box = useRef(null);
  const tab = tabs.find((t) => t.id === active);

  useEffect(() => {
    terminals.mount(box.current);
    const observer = new ResizeObserver(() => terminals.fitSoon());
    observer.observe(box.current);
    addEventListener('ide:terminal', terminals.focus);
    return () => { observer.disconnect(); removeEventListener('ide:terminal', terminals.focus); };
  }, []);
  // Espera a que el tema nuevo esté aplicado antes de copiar sus colores
  useEffect(() => { const id = requestAnimationFrame(() => terminals.paint()); return () => cancelAnimationFrame(id); }, [theme, fonts, personal]);
  terminals.onLink((path, line) => { const p = resolvePath(path); if (p) goLine(p, line); });
  terminals.onEmpty(() => setShowBottom(false));

  // Arrastrar el borde de arriba cambia el alto
  const resize = (e) => {
    const from = e.clientY, th = personal.th, handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = (m) => setPersonal((p) => ({ ...p, th: Math.round(Math.max(110, Math.min(innerHeight * 0.7, th + from - m.clientY))) }));
    handle.onpointerup = () => { handle.onpointermove = null; };
  };
  const focus = () => setTimeout(terminals.focus);
  const show = (id) => { setPanel('term'); terminals.select(id); focus(); };

  return (
    <section id="bottom" style={showBottom ? undefined : { display: 'none' }}>
      <div className="asa" title="Arrastra para cambiar el alto" onPointerDown={resize} />
      <div className="ph">
        <span className="row pestanas">
          {tabs.map((t, i) => (
            <span key={t.id} className={`terminal-tab${panel === 'term' && t.id === active ? ' on' : ''}`}>
              <button id={i ? undefined : 'tabTerm'} className={panel === 'term' && t.id === active ? 'on' : ''} onClick={() => show(t.id)}>{t.kind === 'task' && t.running && <i className="vivo" />}{t.title}</button>
              {t.kind !== 'output' && <Btn icon="x" title="Cerrar" aria-label={`Cerrar ${t.title}`} onClick={() => terminals.close(t.id)} />}
            </span>
          ))}
          <Btn icon="plus" id="termNueva" title="Nueva terminal" aria-label="Nueva terminal" onClick={() => { setPanel('term'); terminals.add(); focus(); }} />
          <button id="tabProb" className={panel === 'probs' ? 'on' : ''} onClick={() => setPanel('probs')}>Problemas ({problemList.length})</button>
        </span>
        <span className="row acciones">
          <span className="servidor">{server}</span>
          {tab?.kind === 'task' && tab.running && <Btn icon="square" id="termParar" title="Detener" aria-label="Detener" onClick={stop} />}
          <Btn icon="trash-2" title="Limpiar" aria-label="Limpiar terminal" onClick={() => { terminals.clear(); focus(); }} />
        </span>
      </div>
      <div id="term" ref={box} hidden={panel !== 'term'} />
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
