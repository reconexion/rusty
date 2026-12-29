// Crear, renombrar y borrar archivos (abre los diálogos)
import { backend } from './services/backend';

const validName = (n) => /^[^\\/:*?"<>|]+$/.test(n) && !/^\.+$/.test(n) && !/[. ]$/.test(n);

export function useFileActions({ cur, dropTab, openFile, setModal, log, fail, refreshTree, refreshGit, saveFile, keepVersion, now }) {
  const isFile = () => now.current.tree.some((t) => t[0] === cur && t[2] !== 'd');
  const needFile = (then) => (isFile() ? then() : log('Abre primero un archivo del proyecto', 'var(--new)'));
  const refresh = () => Promise.all([refreshTree(), refreshGit()]);

  const newFile = () => setModal({ type: 'new', onOk: (dir, name) => {
    if (!validName(name)) { log('Nombre no válido', 'var(--new)'); return false; }
    const p = dir ? `${dir}/${name}` : name;
    backend.createFile(p).then(refresh).then(() => openFile(p)).catch(fail);
  } });

  const renameFile = () => needFile(() => setModal({ type: 'rename', path: cur, onOk: (name) => {
    if (!validName(name)) return false;
    const p = cur.slice(0, cur.length - cur.split('/').pop().length) + name;
    if (p === cur) return true;
    (async () => {
      if (cur in now.current.files && !(await saveFile(cur))) return;
      await backend.renameFile(cur, p);
      dropTab(cur);
      await refresh();
      await openFile(p);
    })().catch(fail);
  } }));

  const deleteFile = () => needFile(() => setModal({ type: 'delete', path: cur, onOk: () => {
    const text = now.current.files[cur];
    backend.deleteFile(cur).then(() => { if (text) keepVersion(cur, text); dropTab(cur); return refresh(); }).catch(fail);
  } }));

  return { newFile, renameFile, deleteFile };
}
