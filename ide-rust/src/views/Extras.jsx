import { useEffect, useState } from 'react';
import { useIde } from '../context';
import { backend } from '../services/backend';
import { fileName } from '../components/Icon';

export function TodoView() {
  const { goLine, git, saved } = useIde();
  const [todos, setTodos] = useState(null);
  useEffect(() => { backend.todos().then(setTodos, () => setTodos([])); }, [git, saved]);
  return (
    <div className="form">
      <h3>Pendientes</h3><span>Escribe // TODO en cualquier archivo, guarda y aparece aquí.</span>
      <div id="todos">
        {todos && !todos.length && 'Nada pendiente (◠‿◠)'}
        {todos?.map(([p, i, text]) => <button key={p + i} onClick={() => goLine(p, i)}>☐ {text || '(sin texto)'} — {fileName(p)}:{i + 1}</button>)}
      </div>
    </div>
  );
}

export function CapsuleView() {
  const { capsule, tree, setContent, writeFile, openFile, log } = useIde();
  const restore = async (s) => {
    if (!tree.some((t) => t[0] === s.p)) {
      if (await writeFile(s.p, s.c)) { openFile(s.p); log('Archivo recuperado', 'var(--ok)'); }
      return;
    }
    await openFile(s.p); setContent(s.p, s.c); log('Versión recuperada; guarda para conservarla', 'var(--ok)');
  };
  return (
    <div className="form">
      <h3>Cápsula del tiempo</h3>
      {!capsule.length && <span>Guarda un cambio y aquí aparecerá la versión anterior.</span>}
      {capsule.map((s) => (
        <div key={s.t + s.p} className="card">
          <b>{fileName(s.p)} · {new Date(s.t).toLocaleString('es-MX')}</b>
          <pre className="mono">{s.c.split('\n').slice(0, 4).join('\n')}</pre>
          <div className="row"><button onClick={() => restore(s)}>Recuperar</button></div>
        </div>
      ))}
    </div>
  );
}
