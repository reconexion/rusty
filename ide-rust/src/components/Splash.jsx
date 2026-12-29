import { useEffect, useState } from 'react';
import './splash.css';
import { LOGO as url } from '../lib/logo';

// Pantalla de carga: solo el logo PNG con un reflejo plateado que lo recorre.
// Cambia public/logo.png por tu logo (fondo transparente).
export function Splash({ onDone }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setLeaving(true), 2400);
    const b = setTimeout(onDone, 2900);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);
  return (
    <div className={`splash${leaving ? ' out' : ''}`} role="img" aria-label="Cargando">
      <div className="splash-logo">
        <img src={url} alt="" />
        <span className="shine" style={{ WebkitMaskImage: `url(${url})`, maskImage: `url(${url})` }} />
      </div>
    </div>
  );
}
