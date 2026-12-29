// Lo que el editor recuerda entre pestañas, y el puente para vaciar cambios pendientes.
export const live = { ide: null, path: null, view: null, timer: 0 };
export const memory = new Map(); // ruta → { state, top }

/** Pasa a React lo último que se escribió. Se llama antes de guardar, cerrar o ejecutar. */
export function flushEditor() {
  if (!live.timer) return;
  clearTimeout(live.timer);
  live.timer = 0;
  const text = live.view.state.doc.toString();
  live.ide.lsp.current?.settle(live.path, text);
  live.ide.setContent(live.path, text);
}
