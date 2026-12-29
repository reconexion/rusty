import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useIde } from '../context';
import { Btn, iconFor, fileName } from './Icon';

const parentOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf('/')));

const Row = memo(function Row({ path, level, dir, closed, on, status, i, act }) {
  return (
    <Btn icon={dir ? 'folder-open' : iconFor(path)} className={`it${on ? ' on' : ''}${dir ? ' tree-dir' : ''}${closed ? ' cerrada d-off' : ''}`} title={path}
      style={{ paddingLeft: 10 + level * 18, color: status === 'nuevo' ? 'var(--ok)' : status ? 'var(--mod)' : undefined, animationDelay: Math.min(i, 20) * 35 + 'ms' }}
      onClick={() => act.current(path, dir)}>{fileName(path)}</Btn>
  );
});

export function FileTree() {
  const { root, tree, cur, openFile, files, saved, base, showTree, newFile, renameFile, deleteFile } = useIde();
  const [closed, setClosed] = useState(new Set());

  // En proyectos grandes las carpetas de adentro empiezan cerradas
  const seen = useRef(null);
  useEffect(() => {
    if (seen.current === root) return;
    seen.current = root;
    setClosed(new Set(tree.length > 250 ? tree.filter((t) => t[2] === 'd').map((t) => t[0]) : []));
  }, [root, tree]);

  const visible = useMemo(() => {
    const hidden = new Set(), out = [];
    for (const t of tree) {
      const p = parentOf(t[0]);
      if (hidden.has(p) || closed.has(p)) { if (t[2] === 'd') hidden.add(t[0]); continue; }
      out.push(t);
    }
    return out;
  }, [tree, closed]);

  const act = useRef(null);
  act.current = (path, dir) => {
    if (!dir) return openFile(path);
    setClosed((c) => { const next = new Set(c); if (!next.delete(path)) next.add(path); return next; });
  };
  return (
    <nav id="tree" style={showTree ? undefined : { display: 'none' }}>
      <div className="ph">Proyecto
        <span className="row tops">
          <Btn id="tnew" icon="plus" title="Nuevo archivo" onClick={newFile} />
          <Btn id="tren" icon="pencil" title="Renombrar" onClick={renameFile} />
          <Btn id="tdel" icon="trash-2" title="Borrar" onClick={deleteFile} />
        </span>
      </div>
      <div id="files">
        {visible.map(([path, level, type], i) => (
          <Row key={path} path={path} level={level} dir={type === 'd'} closed={closed.has(path)} on={path === cur} i={i} act={act}
            status={base.get(path) ?? (path in files && files[path] !== saved[path] ? 'modificado' : undefined)} />
        ))}
      </div>
    </nav>
  );
}
