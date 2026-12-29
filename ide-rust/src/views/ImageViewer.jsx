import { useEffect, useRef, useState } from 'react';
import { useIde } from '../context';
import { backend } from '../services/backend';
import { Btn } from '../components/Icon';

const TYPES = { jpg: 'jpeg', svg: 'svg+xml', ico: 'x-icon' };

// Skin de ejemplo de 32×32 para la versión de navegador
const PIXELS = [[8,2,16,12,'#c99470'],[8,2,16,3,'#2b2b33'],[11,7,3,2,'#1d2638'],[18,7,3,2,'#1d2638'],[8,14,16,11,'#6d7280'],[4,14,4,10,'#6d7280'],[24,14,4,10,'#6d7280'],[4,24,4,3,'#222'],[24,24,4,3,'#222'],[9,25,6,7,'#2f4263'],[17,25,6,7,'#2f4263']];
function sample() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  for (const [x, y, w, h, color] of PIXELS) { g.fillStyle = color; g.fillRect(x, y, w, h); }
  return c.toDataURL();
}

export function ImageViewer() {
  const { cur } = useIde();
  const [url, setUrl] = useState(null);
  const [size, setSize] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [grid, setGrid] = useState(false);
  const [error, setError] = useState('');
  const stage = useRef(null);

  useEffect(() => {
    if (!backend.real) return setUrl(sample());
    let made, gone = false;
    const ext = cur.split('.').pop().toLowerCase();
    backend.readBinary(cur).then((bytes) => { if (!gone) setUrl((made = URL.createObjectURL(new Blob([bytes], { type: 'image/' + (TYPES[ext] ?? ext) })))); }, (e) => setError(String(e)));
    return () => { gone = true; URL.revokeObjectURL(made); };
  }, [cur]);
  // Al abrir, llena la vista sin pasarse: los pixel art se ven grandes y las fotos completas
  const loaded = ({ target: { naturalWidth: w, naturalHeight: h } }) => {
    const box = stage.current.parentElement, fit = Math.min((box.clientWidth - 60) / w, (box.clientHeight - 110) / h);
    setSize({ w, h });
    setZoom(fit >= 1 ? Math.min(14, Math.floor(fit)) : Math.max(0.05, fit));
  };
  const step = (k) => setZoom((z) => Math.min(40, Math.max(0.05, z >= 1 && k < 1 && z < 2 ? z / 1.5 : z * k)));
  return (
    <>
      <div className="tools">
        <Btn icon="zoom-in" onClick={() => step(1.5)}>Acercar</Btn>
        <Btn icon="zoom-out" onClick={() => step(1 / 1.5)}>Alejar</Btn>
        <Btn icon="scan" onClick={() => setZoom(1)}>1:1</Btn>
        <Btn icon="grid-3x3" onClick={() => setGrid(!grid)}>Cuadrícula</Btn>
        {size && <span style={{ color: 'var(--mut)' }}>{size.w}×{size.h} · {Math.round(zoom * 100)}%</span>}
      </div>
      <div className="stage" ref={stage}>
        {error && <p className="aviso">{error}</p>}
        {url && (
          <div className="foto">
            <img src={url} alt={cur} onLoad={loaded} onError={() => setError('No pude mostrar esta imagen')} style={size ? { width: size.w * zoom, height: size.h * zoom } : { visibility: 'hidden' }} />
            {grid && zoom > 2 && <div className="rejilla" style={{ background: `linear-gradient(#8888 1px,transparent 1px) 0 0/${zoom}px ${zoom}px,linear-gradient(90deg,#8888 1px,transparent 1px) 0 0/${zoom}px ${zoom}px` }} />}
          </div>
        )}
      </div>
    </>
  );
}
