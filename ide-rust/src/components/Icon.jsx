import { ICONS } from '../data/icons';

export function Icon({ name }) {
  return (
    <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ICONS[name] || '' }} />
  );
}

export function Btn({ icon, children, className = '', ...props }) {
  return (
    <button type="button" data-i={icon} className={`hi ${className}`} {...props}>
      {icon && <Icon name={icon} />}{children}
    </button>
  );
}

export const fileName = (path) => path.split('/').pop();

export function iconFor(path) {
  const special = { Git: 'git-branch', Isla: 'tree-palm', Juego: 'gamepad-2', Ajustes: 'settings', Snippets: 'braces', Historial: 'git-branch', Pendientes: 'check', Escena: 'box' };
  if (special[path]) return special[path];
  const ext = path.split('.').pop();
  return { glb: 'box', png: 'image', toml: 'file-cog', rs: 'file-code' }[ext] || 'file-x';
}
