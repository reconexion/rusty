import { useEffect, useState } from 'react';
import { LOGO } from '../lib/logo';

// Logo en dos tonos que toman el color del tema (--ac).
// La máscara de luces se calcula una vez a partir de public/logo.png.
let luces;
function calcularLuces() {
  luces ??= new Promise((listo, error) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const brillo = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
        p[i + 3] *= Math.min(1, Math.max(0, (brillo - 35) / 130));
      }
      g.putImageData(d, 0, 0);
      listo(c.toDataURL());
    };
    img.onerror = error;
    img.src = LOGO;
  });
  return luces;
}

const mascara = (url) => ({ WebkitMaskImage: `url("${url}")`, maskImage: `url("${url}")` });

export function LogoDuo() {
  const [luz, setLuz] = useState(null);
  useEffect(() => { calcularLuces().then(setLuz, () => {}); }, []);
  return (
    <span className="marca" aria-hidden="true">
      <span className="sombra" style={mascara(LOGO)} />
      {luz && <span className="luz" style={mascara(luz)} />}
    </span>
  );
}
