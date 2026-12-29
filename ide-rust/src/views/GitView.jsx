import { useEffect, useState } from 'react';
import { useIde } from '../context';
import { backend } from '../services/backend';

export function GitView() {
  const { git, changes, commits, commit, log } = useIde();
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState(null);
  const [diff, setDiff] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!selected) return setDiff([]);
    let gone = false;
    backend.gitDiff(selected).then((d) => !gone && setDiff(d), (e) => !gone && setDiff([['del', String(e)]]));
    return () => { gone = true; };
  }, [selected, git]);
  const submit = async () => {
    if (busy) return;
    if (!message.trim() || (!changes.length && git.esRepo)) return log('Escribe un mensaje y haz algún cambio', 'var(--new)');
    setBusy(true);
    if (await commit(message.trim())) { setMessage(''); setSelected(null); }
    setBusy(false);
  };
  return (
    <div className="form">
      <h3>{git.esRepo ? `Cambios en ${git.rama} (${changes.length})` : 'Este proyecto todavía no usa Git'}</h3>
      {!git.esRepo && <span>El primer commit crea el repositorio en esta carpeta.</span>}
      <div id="gch">
        {git.esRepo && !changes.length && 'No hay cambios (ᵕ—_—)'}
        {changes.slice(0, 300).map(([p, status]) => <button key={p} onClick={() => setSelected(p)}>{status} · {p}</button>)}
        {changes.length > 300 && <span>y {changes.length - 300} más…</span>}
      </div>
      <label>Mensaje del commit<input maxLength={80} value={message} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} /></label>
      <div className="row"><button onClick={submit} disabled={busy}>Commit</button></div>
      {selected && <div id="gdiff" className="card"><b>{selected}</b>{diff.map(([cls, line], i) => <div key={i} className={'mono ' + cls} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{line}</div>)}</div>}
      <h3>Historial</h3>
      <div id="glog">{commits.map(([m, n]) => <div key={n}>● #{n}  {m}</div>)}</div>
    </div>
  );
}
