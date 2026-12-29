import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useIde } from '../context';
import { ANIMS, paintModel } from '../lib/model3d';
import { Btn, fileName } from './Icon';

// three.js solo se carga al abrir un .glb de verdad
const GlbViewer = lazy(() => import('./GlbViewer'));

export function ModelViewer({ path, anim, big, onClose }) {
  const { resolveAsset, real } = useIde();
  const file = resolveAsset(path);
  return (
    <div id={big ? 'big' : 'win'}>
      {!big && <div className="ph"><span>{fileName(path)}</span><Btn icon="x" aria-label="Cerrar" onClick={onClose} /></div>}
      {file && real ? <Suspense fallback={<canvas />}><GlbViewer key={file} path={file} anim={anim} /></Suspense> : <BlockViewer path={path} anim={anim} />}
    </div>
  );
}

// Modelo de bloques de la maqueta: se usa mientras el proyecto no tenga ese .glb
function BlockViewer({ path, anim }) {
  const { anim: settings } = useIde();
  const car = path.includes('auto');
  const list = ANIMS[car ? 'auto' : 'heroe'];
  const [act, setAct] = useState(anim);
  const [paused, setPaused] = useState(false);
  const [spin, setSpin] = useState(settings.giro && settings.on);
  const canvas = useRef(null);
  const view = useRef({ t: 0, a: 0.7, drag: null });
  const live = useRef({});
  live.current = { act: list.includes(act) ? act : 'quieto', paused, spin, settings };

  useEffect(() => { setAct(anim); setPaused(false); }, [path, anim]);
  useEffect(() => {
    const g = canvas.current.getContext('2d');
    let last = 0, raf = 0;
    const loop = (now) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const v = view.current, s = live.current;
      if (!s.paused && s.settings.on) { v.t += dt * s.settings.m3d; if (s.spin && v.drag === null) v.a += dt * 0.6; }
      paintModel(g, car, { t: v.t, a: v.a, act: s.act });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [car]);

  return (
    <>
      <canvas ref={canvas} width="600" height="420"
        onPointerDown={(e) => { view.current.drag = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerUp={() => { view.current.drag = null; }}
        onPointerMove={(e) => { const v = view.current; if (v.drag !== null) { v.a += (e.clientX - v.drag) * 0.012; v.drag = e.clientX; } }} />
      <Anims list={list} act={act} onAct={(n) => { setAct(n); setPaused(false); }} onPause={() => setPaused(!paused)} onSpin={() => setSpin(!spin)} />
    </>
  );
}

export function Anims({ list, act, onAct, onPause, onSpin }) {
  return (
    <div className="anims">
      {list.map((n) => <button key={n} className={act === n ? 'on' : ''} onClick={() => onAct(n)}>{n}</button>)}
      <button onClick={onPause}>Pausa</button>
      <button onClick={onSpin}>Giro</button>
    </div>
  );
}
