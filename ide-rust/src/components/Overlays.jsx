import { useEffect, useState } from 'react';
import { useIde } from '../context';
import { Btn, fileName } from './Icon';
import { read, write } from '../lib/store';
import { backend } from '../services/backend';

export function Toast() {
  const { toast, setToast } = useIde();
  if (!toast) return null;
  return <div id="toast"><span>{toast}</span><Btn icon="x" aria-label="Cerrar" onClick={() => setToast('')} /></div>;
}

export function Modal() {
  const { modal, setModal } = useIde();
  if (!modal) return null;
  const Body = { new: NewFile, rename: Rename, delete: Delete, search: Search, unsaved: Unsaved, note: Note, help: Help }[modal.type];
  const close = () => setModal(null);
  return (
    <div id="md" className="overlay" onClick={(e) => e.target === e.currentTarget && close()}>
      <Body modal={modal} close={close} />
    </div>
  );
}

function Form({ children, ok, onOk, close }) {
  return (
    <form className="box" onSubmit={(e) => { e.preventDefault(); if (onOk?.() !== false) close(); }}>
      {children}
      <div className="acts"><button type="button" onClick={close}>{ok ? 'Cancelar' : 'Cerrar'}</button>{ok && <button type="submit">{ok}</button>}</div>
    </form>
  );
}

function NewFile({ modal, close }) {
  const { tree, cur } = useIde();
  const dirs = tree.filter((t) => t[2] === 'd').map((t) => t[0]);
  const near = cur?.split('/').slice(0, -1).join('/');
  const [dir, setDir] = useState(dirs.includes(near) ? near : dirs.includes('juego/src') ? 'juego/src' : dirs.includes('src') ? 'src' : '');
  const [name, setName] = useState('');
  return (
    <Form ok="Crear" close={close} onOk={() => modal.onOk(dir, name.trim())}>
      <b>Nuevo archivo</b>
      <label>Carpeta<select value={dir} onChange={(e) => setDir(e.target.value)}>
        {dirs.map((d) => <option key={d}>{d}</option>)}<option value="">(raíz)</option>
      </select></label>
      <label>Nombre<input required autoFocus placeholder="enemigo.rs" value={name} onChange={(e) => setName(e.target.value)} /></label>
    </Form>
  );
}

function Rename({ modal, close }) {
  const [name, setName] = useState(fileName(modal.path));
  return (
    <Form ok="Renombrar" close={close} onOk={() => modal.onOk(name.trim())}>
      <b>Renombrar {fileName(modal.path)}</b>
      <label>Nuevo nombre<input required autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
    </Form>
  );
}

const Delete = ({ modal, close }) => (
  <Form ok="Borrar" close={close} onOk={modal.onOk}>
    <b>¿Borrar {fileName(modal.path)}?</b><span>Se borra del disco. Si es de texto, queda una copia en la Cápsula del tiempo.</span>
  </Form>
);

function Note({ close }) {
  const { project } = useIde();
  const [note, setNote] = useState(() => read('notas', {})[project] || '');
  return (
    <Form ok="Guardar" close={close} onOk={() => write('notas', { ...read('notas', {}), [project]: note.trim() })}>
      <b>¿Dónde me quedé?</b><span>Escribe qué sigue. Aparece al volver a abrir este proyecto.</span>
      <label>Nota<input autoFocus maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
    </Form>
  );
}

const Help = ({ close }) => (
  <Form close={close}>
    <b>Atajos</b>
    <span>Ctrl+S: guardar<br />Ctrl+F: buscar y reemplazar<br />Ctrl+Shift+S: guardar todo<br />Shift Shift: buscar en todo<br />F5: jugar<br />Ctrl+J: terminal<br />F12 o Ctrl+clic: ir a la definición<br />Tab o Enter: aceptar sugerencia<br />Clic en un número de línea: punto de interrupción</span>
  </Form>
);

function Search({ close }) {
  const ide = useIde();
  const [q, setQ] = useState('');
  const query = q.toLowerCase();
  const [found, setFound] = useState([]);
  useEffect(() => {
    if (query.length < 2) return setFound([]);
    let gone = false;
    const id = setTimeout(() => backend.search(query).then((r) => !gone && setFound(r), () => {}), 120);
    return () => { gone = true; clearTimeout(id); };
  }, [query]);
  const actions = [['Guardar todo', ide.saveAll], ['Nuevo archivo', ide.newFile], ['Jugar', ide.play], ['Depurar', ide.debugStart], ['Ajustes', () => ide.openFile('Ajustes')], ['Git', () => ide.openFile('Git')]];
  const items = [
    ...ide.tree.filter((t) => t[2] !== 'd').map((t) => [t[0], () => ide.openFile(t[0])]),
    ...actions.map(([t, f]) => ['Acción: ' + t, f]),
  ].filter(([t]) => t.toLowerCase().includes(query));
  items.splice(query ? 40 : 30);
  found.forEach(([p, i, line]) => items.push([`${fileName(p)}:${i + 1}  ${line}`, () => ide.goLine(p, i)]));
  const go = (f) => { close(); f(); };
  return (
    <form className="box" onSubmit={(e) => { e.preventDefault(); if (items[0]) go(items[0][1]); }}>
      <b>Buscar en todo</b>
      <input autoFocus placeholder="Archivo, acción o texto" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="dirs">{items.map(([t, f], i) => <button type="button" key={i} onClick={() => go(f)}>{t}</button>)}</div>
      <div className="acts"><button type="button" onClick={close}>Cerrar</button></div>
    </form>
  );
}

function Unsaved({ modal, close }) {
  const { log } = useIde();
  const leave = async (keep) => {
    if (keep && !(await modal.save())) return log('No se cerró: hay cambios que no se pudieron guardar', 'var(--new)');
    close(); modal.then();
  };
  return (
    <form className="box" onSubmit={(e) => { e.preventDefault(); leave(true); }}>
      <b>Hay cambios sin guardar</b><span>¿Qué hago con {modal.name === 'el proyecto' ? 'los cambios del proyecto' : `los cambios de ${modal.name}`}?</span>
      <div className="acts">
        <button type="button" onClick={close}>Cancelar</button>
        <button type="button" onClick={() => leave(false)}>Descartar</button>
        <button type="submit" autoFocus>Guardar</button>
      </div>
    </form>
  );
}

/** Una variable; las que tienen contenido se despliegan al hacer clic */
function Variable({ name, value, type, ref_, level }) {
  const { debugChildren } = useIde();
  const [inside, setInside] = useState(null);
  const toggle = () => (inside ? setInside(null) : debugChildren(ref_).then(setInside).catch(() => setInside([])));
  const short = type.replace(/\b(?:\w+::)+/g, '');
  const text = <><span className="vn">{name}</span>{value ? ` = ${value}` : ''}{!value && short && <span className="vt"> {short}</span>}</>;
  return (
    <>
      {ref_ > 0
        ? <button className="var" title={type} aria-expanded={!!inside} style={{ paddingLeft: level * 12 }} onClick={toggle}>{inside ? '▾' : '▸'} {text}</button>
        : <div className="var" title={type} style={{ paddingLeft: level * 12 + 14 }}>{text}</div>}
      {inside?.map((v, i) => <Variable key={v.name + i} {...v} ref_={v.ref} level={level + 1} />)}
      {inside && !inside.length && <div className="var vt" style={{ paddingLeft: level * 12 + 26 }}>vacío</div>}
    </>
  );
}

export function Debugger() {
  const { debug, debugStep, stop } = useIde();
  if (!debug) return null;
  const { p, i, vars } = debug;
  return (
    <div id="dbg">
      <div className="ph"><span>Pausado en {fileName(p)}:{i + 1}</span></div>
      <div className="vars mono">{vars.length ? vars.map((v, n) => <Variable key={v.name + n} {...v} ref_={v.ref} level={0} />) : 'Sin variables todavía'}</div>
      <div className="row">
        <button onClick={() => debugStep('continue')}>Continuar</button>
        <button onClick={() => debugStep('next')}>Paso</button>
        <button onClick={stop}>Terminar</button>
      </div>
    </div>
  );
}
