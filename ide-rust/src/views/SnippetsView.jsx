import { useState } from 'react';
import { useIde } from '../context';
import { Btn, fileName } from '../components/Icon';
import { backend } from '../services/backend';

export function SnippetsView() {
  const { snippets, setSnippets, files, setContent, lastRs, openFile, log } = useIde();
  const [editing, setEditing] = useState(-1);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const insert = async (text) => {
    if (!lastRs) return log('Abre primero un archivo .rs', 'var(--new)');
    const before = files[lastRs] ?? (await backend.readText(lastRs).catch(() => ''));
    await openFile(lastRs);
    setContent(lastRs, before + '\n\n' + text);
  };
  const reset = () => { setEditing(-1); setName(''); setCode(''); };
  const submit = () => {
    if (!name.trim() || !code.trim()) return log('Ponle nombre y código al snippet', 'var(--new)');
    const item = { n: name.trim(), c: code };
    setSnippets(editing < 0 ? [...snippets, item] : snippets.map((s, i) => (i === editing ? item : s)));
    reset();
  };
  return (
    <div className="form">
      <label>Nombre<input maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Código<textarea rows={4} spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} /></label>
      <div className="row"><Btn icon={editing < 0 ? 'plus' : 'check'} onClick={submit}>{editing < 0 ? 'Agregar' : 'Guardar cambios'}</Btn></div>
      {snippets.map((s, i) => (
        <div key={i} className="card">
          <b>{s.n}</b><pre>{s.c}</pre>
          <div className="row">
            <Btn icon="corner-down-left" onClick={() => insert(s.c)}>Insertar en {lastRs ? fileName(lastRs) : 'un .rs'}</Btn>
            <Btn icon="pencil" onClick={() => { setEditing(i); setName(s.n); setCode(s.c); }}>Editar</Btn>
            <Btn icon="trash-2" onClick={() => { setSnippets(snippets.filter((_, k) => k !== i)); reset(); }}>Borrar</Btn>
          </div>
        </div>
      ))}
    </div>
  );
}
