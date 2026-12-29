import { LogoDuo } from './LogoDuo';
import { useEffect, useState } from 'react';
import { useIde } from '../context';
import { read, write } from '../lib/store';
import { Btn, Icon } from './Icon';
import { ThemeSelect } from './TopBar';
import { backend } from '../services/backend';

const DEFAULT_RECENTS = backend.real ? [] : [['mi-juego', '~/Proyectos/mi-juego'], ['editor-mapas', '~/Proyectos/editor-mapas'], ['prueba-fisicas', '~/Proyectos/pruebas/prueba-fisicas']];
const COLORS = ['#3b6fd4', '#8a5cc9', '#2f8f62', '#c0663b', '#b04668'];

export function Welcome() {
  const { openProject } = useIde();
  const [tab, setTab] = useState('p');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null);
  const [recents, setRecents] = useState(() => read('recientes', DEFAULT_RECENTS));
  // Se escribe directo: al abrir un proyecto esta pantalla desaparece antes de que React guarde
  const saveRecents = (list) => { write('recientes', list); setRecents(list); };
  const [error, setError] = useState('');
  const openPath = async (path) => {
    setError('');
    try {
      const { nombre, raiz } = await openProject(path);
      saveRecents([[nombre, raiz], ...recents.filter((r) => r[1] !== raiz)].slice(0, 12));
    } catch (e) {
      setError(typeof e === 'string' ? e : e.message);
      if (/No existe la carpeta/.test(e)) saveRecents(recents.filter((r) => r[1] !== path));
    }
  };
  const pick = async () => { const path = await backend.pickFolder(); if (path) openPath(path); };
  const shown = recents.filter((r) => r.join(' ').toLowerCase().includes(query.toLowerCase()));
  return (
    <div id="home">
      <div id="wbox">
        <aside id="wnav">
          <div className="brand"><LogoDuo /><b>Rusty</b></div>
          <Btn icon="folder-open" className={tab === 'p' ? 'on' : ''} onClick={() => setTab('p')}>Proyectos</Btn>
          <Btn icon="settings" className={tab === 'c' ? 'on' : ''} onClick={() => setTab('c')}>Personalizar</Btn>
        </aside>
        {tab === 'p' ? (
          <section id="wp">
            <div className="whead">
              <input id="wq" placeholder="Buscar proyectos" aria-label="Buscar proyectos" value={query} onChange={(e) => setQuery(e.target.value)} />
              <Btn id="wnew" icon="plus" onClick={() => setDialog('new')}>Nuevo proyecto</Btn>
              <Btn id="wopen" icon="folder-open" onClick={pick}>Abrir</Btn>
              <Btn id="wclone" icon="git-branch" onClick={() => setDialog('clone')}>Clonar</Btn>
            </div>
            <div id="wlist">
              {shown.map(([name, path], i) => (
                <button key={path} className="prj" style={{ animationDelay: i * 40 + 'ms' }} onClick={() => openPath(path)}>
                  <i style={{ background: COLORS[name.length % 5] }}>{name.slice(0, 2).toUpperCase()}</i>
                  <span><b>{name}</b><small>{path}</small></span>
                </button>
              ))}
              {error && <p className="aviso">{error}</p>}
              {!shown.length && <div className="empty">{recents.length ? <>(╥﹏╥)<br />No hay proyectos con ese nombre</> : <>(◠‿◠)<br />Crea tu primer proyecto o abre una carpeta</>}</div>}
            </div>
          </section>
        ) : (
          <section id="wc"><h3>Personalizar</h3><label>Tema <span className="pal"><ThemeSelect /></span></label><p>Las fuentes y animaciones están en Ajustes dentro del proyecto.</p></section>
        )}
      </div>
      {dialog && <ProjectDialog type={dialog} onClose={() => setDialog(null)} onOpen={openPath} />}
    </div>
  );
}

function ProjectDialog({ type, onClose, onOpen }) {
  const [folder, setFolder] = useState('');
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('juego');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { backend.projectsFolder().then(setFolder, () => {}); }, []);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const value = name.trim();
      const path = type === 'new'
        ? await backend.newProject(folder, value, template)
        : await backend.clone(value, folder, value.replace(/[\\/]+$/, '').replace(/\.git$/, '').split(/[\\/:]/).pop());
      onClose();
      onOpen(path);
    } catch (err) { setError(typeof err === 'string' ? err : err.message); setBusy(false); }
  };
  return (
    <div id="dlg">
      <form id="dbox" onSubmit={submit}>
        <b>{{ new: 'Nuevo proyecto', clone: 'Clonar repositorio' }[type]}</b>
        <label>{type === 'clone' ? 'URL del repositorio' : 'Nombre'}<input required autoFocus spellCheck={false} placeholder={type === 'new' ? 'mi-juego' : 'https://…'} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Ubicación<input required spellCheck={false} value={folder} onChange={(e) => setFolder(e.target.value)} /></label>
        {type === 'new' && (
          <label>Tipo<span className="pal"><select value={template} onChange={(e) => setTemplate(e.target.value)}>
            <option value="juego">Videojuego 3D (motor, editor y juego)</option>
            <option value="vacio">Rust vacío (cargo new)</option>
          </select></span></label>
        )}
        {error && <p className="aviso">{error}</p>}
        <div className="acts"><button type="button" onClick={onClose}>Cancelar</button><button type="submit" disabled={busy}>{busy ? 'Un momento…' : { new: 'Crear', clone: 'Clonar' }[type]}</button></div>
      </form>
    </div>
  );
}
