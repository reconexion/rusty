// Temas, fuentes, animaciones y personalización
import { useEffect } from 'react';
import { useStored, read } from './lib/store';

export const FONTS = {
  fui: ['Fredoka', 'Nunito', 'Comfortaa', 'Rajdhani', 'Orbitron'],
  fcode: ['JetBrains Mono', 'Fira Code', 'Source Code Pro', 'Space Mono', 'VT323'],
};
export const PERSONAL_DEFAULTS = { custom: false, cbg: '#101114', cpanel: '#1b1d21', ctx: '#eef0f2', cac: '#c3c8d0', rad: 12, tw: 240, th: 210, right: false, kao: true, nums: true, compact: false, pausa: 45 };
const ANIM_DEFAULTS = { on: true, vel: 1, entrada: true, fondo: true, brillo: true, flota: true, botones: true, giro: true, m3d: 1 };

export function useAppearance(themes) {
  const [theme, setThemeIndex] = useStored('tema', themes.findIndex((t) => t[0] === 'Metal'));
  const [fonts, setFonts] = useStored('fuentes', { fui: 'Fredoka', fcode: 'JetBrains Mono', fs: 13 });
  const [anim, setAnim] = useStored('animaciones', ANIM_DEFAULTS);
  const [stored, setPersonal] = useStored('persona', PERSONAL_DEFAULTS);
  const [bgImage, setBgImage] = useStored('fondo', null);
  const [fishImages, setFishImages] = useStored('peces', []);
  const personal = { ...PERSONAL_DEFAULTS, ...stored };

  useEffect(() => {
    const [, tint, mix, cls = ''] = themes[theme] ?? themes[0];
    const root = document.documentElement, style = root.style;
    root.className = cls;
    const set = (k, v) => style.setProperty('--' + k, v);
    set('tint', tint); set('mix', mix);
    set('fui', `"${fonts.fui}"`); set('fcode', `"${fonts.fcode}"`); set('fs', fonts.fs + 'px');
    for (const k of ['cbg', 'cpanel', 'ctx', 'cac']) set(k, personal[k]);
    set('rad', personal.rad + 'px'); set('tw', personal.tw + 'px'); set('th', personal.th + 'px');
    if (bgImage) set('img', `url("${bgImage}")`);
    const flags = { custom: personal.custom, right: personal.right, nokao: !personal.kao, nonums: !personal.nums, compact: personal.compact, bgimg: !!bgImage };
    Object.entries(flags).forEach(([c, on]) => root.classList.toggle(c, on));
    for (const k of ['on', 'entrada', 'fondo', 'brillo', 'flota', 'botones']) document.body.classList.toggle('sin-' + k, !anim[k]);
    document.getAnimations().forEach((a) => { if (!a.effect?.target?.closest?.('.splash')) a.playbackRate = +anim.vel; });
  });

  // Al elegir un tema se apagan los colores propios
  const setTheme = (i) => { setThemeIndex(i); setPersonal({ ...personal, custom: false }); };

  return { themes, theme, setTheme, fonts, setFonts, anim, setAnim, personal, setPersonal, bgImage, setBgImage, fishImages, setFishImages };
}
export const animationsOff = () => read('animaciones', ANIM_DEFAULTS).on === false;
