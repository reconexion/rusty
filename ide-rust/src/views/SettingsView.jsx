import { useState } from 'react';
import { useIde } from '../context';
import { FONTS, PERSONAL_DEFAULTS } from '../useAppearance';
import { IdeConsole } from './IdeConsole';
import { ThemeSelect } from '../components/TopBar';
import './console.css';

const SWITCHES = [['on', 'Todas las animaciones'], ['entrada', 'Entrada de paneles y archivos'], ['fondo', 'Fondo en movimiento'], ['brillo', 'Brillo en las barras y parpadeos'], ['flota', 'Logo e imagen flotando'], ['botones', 'Movimiento al pasar por botones'], ['giro', 'Modelos 3D girando solos']];

const readAsDataURL = (file) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(file); });
const shrink = async (file) => {
  const img = new Image();
  img.src = await readAsDataURL(file);
  await img.decode();
  const k = Math.min(1, 260 / img.width), c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL();
};

export function SettingsView() {
  const ide = useIde();
  const { fonts, setFonts, anim, setAnim, personal, setPersonal } = ide;
  const [json, setJson] = useState(null);

  const field = (key, label, type, extra) => {
    const check = type === 'checkbox';
    return (
      <label className={check ? 'sw' : ''}>{label}
        <input type={type} {...extra} {...(check ? { checked: personal[key] } : { value: personal[key] })}
          onChange={(e) => setPersonal({ ...personal, [key]: check ? e.target.checked : typeof PERSONAL_DEFAULTS[key] === 'number' ? +e.target.value : e.target.value })} />
      </label>
    );
  };
  const apply = () => {
    try {
      const data = JSON.parse(json ?? '{}'), next = { ...personal };
      for (const k in PERSONAL_DEFAULTS) if (typeof data[k] === typeof PERSONAL_DEFAULTS[k]) next[k] = data[k];
      setPersonal(next); setJson(null);
    } catch { ide.log('Ese texto no es una configuración válida', 'var(--new)'); }
  };

  return (
    <div className="form">
      <h3>Apariencia</h3>
      <label>Tema<ThemeSelect /></label>
      {[['fui', 'Fuente de la interfaz'], ['fcode', 'Fuente del código']].map(([k, label]) => (
        <label key={k}>{label}<select value={fonts[k]} onChange={(e) => setFonts({ ...fonts, [k]: e.target.value })}>{FONTS[k].map((f) => <option key={f}>{f}</option>)}</select></label>
      ))}
      <label>Tamaño del código: {fonts.fs} px<input type="range" min="11" max="22" value={fonts.fs} onChange={(e) => setFonts({ ...fonts, fs: +e.target.value })} /></label>
      <pre className="card">{'fn main() { println!("Hola 0O 1lI"); }'}</pre>

      <h3>Animaciones</h3>
      {SWITCHES.map(([k, label]) => <label key={k} className="sw">{label}<input type="checkbox" checked={anim[k]} onChange={(e) => setAnim({ ...anim, [k]: e.target.checked })} /></label>)}
      {[['vel', 'Velocidad de la interfaz'], ['m3d', 'Velocidad de animaciones 3D']].map(([k, label]) => (
        <label key={k}>{label}<input type="range" min="0.25" max="3" step="0.25" value={anim[k]} onChange={(e) => setAnim({ ...anim, [k]: +e.target.value })} /></label>
      ))}

      <h3>Personalización a fondo</h3>
      {field('custom', 'Usar mis propios colores', 'checkbox')}
      <div className="row">{field('cbg', 'Fondo', 'color')}{field('cpanel', 'Paneles', 'color')}{field('ctx', 'Texto', 'color')}{field('cac', 'Acento', 'color')}</div>
      {field('rad', 'Redondez', 'range', { min: 0, max: 24 })}
      {field('tw', 'Ancho del árbol', 'range', { min: 160, max: 420 })}
      {field('th', 'Alto de la terminal', 'range', { min: 110, max: 700 })}
      {field('right', 'Barra y árbol a la derecha', 'checkbox')}
      {field('kao', 'Mostrar caritas', 'checkbox')}
      {field('nums', 'Números de línea', 'checkbox')}
      {field('compact', 'Árbol compacto', 'checkbox')}
      {field('pausa', 'Avisarme para descansar cada (minutos, 0 = nunca)', 'number', { min: 0, max: 240 })}
      <label>Imagen de fondo<input type="file" accept="image/*" onChange={async (e) => e.target.files[0] && ide.setBgImage(await readAsDataURL(e.target.files[0]))} /></label>
      <div className="row">
        <button onClick={() => ide.setBgImage(null)}>Quitar imagen</button>
        <button onClick={() => { setPersonal(PERSONAL_DEFAULTS); ide.setBgImage(null); }}>Restablecer todo</button>
      </div>
      <label>Mi configuración (copia este texto para guardarla, o pega una y aplica)<textarea rows={3} spellCheck={false} value={json ?? JSON.stringify(personal)} onChange={(e) => setJson(e.target.value)} /></label>
      <div className="row"><button onClick={apply}>Aplicar</button></div>

      <h3>Pecera (tema Frutiger Aero)</h3>
      <label>Agrega tus peces en PNG con fondo transparente, mirando a la derecha
        <input type="file" accept="image/png,image/webp" multiple onChange={async (e) => {
          const urls = await Promise.all([...e.target.files].map(shrink));
          ide.setFishImages([...ide.fishImages, ...urls].slice(-8));
        }} />
      </label>
      <div className="row"><button onClick={() => ide.setFishImages([])}>Quitar mis peces</button></div>

      <IdeConsole />
    </div>
  );
}
