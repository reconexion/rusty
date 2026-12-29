// ÚNICA capa que habla con el sistema.
// En la app de escritorio todo llega a Rust (src-tauri); en el navegador se usa la simulación.
import { invoke, Channel } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { simulated } from './simulado';

const desktop = {
  real: true,

  // Proyecto
  pickFolder: async () => (await import('@tauri-apps/plugin-dialog')).open({ directory: true, title: 'Abrir carpeta' }),
  projectsFolder: () => invoke('carpeta_proyectos'),
  openProject: (ruta) => invoke('abrir_proyecto', { ruta }),
  newProject: (carpeta, nombre, plantilla) => invoke('nuevo_proyecto', { carpeta, nombre, plantilla }),
  clone: (url, carpeta, nombre) => invoke('git_clonar', { url, carpeta, nombre }),

  // Archivos (rutas relativas al proyecto)
  tree: () => invoke('leer_arbol'),
  readText: (ruta) => invoke('leer_texto', { ruta }),
  readBinary: (ruta) => invoke('leer_binario', { ruta }),
  writeText: (ruta, texto) => invoke('guardar_texto', { ruta, texto }),
  createFile: (ruta) => invoke('crear_archivo', { ruta }),
  renameFile: (de, a) => invoke('renombrar_archivo', { de, a }),
  deleteFile: (ruta) => invoke('borrar_archivo', { ruta }),
  onDiskChange(callback) {
    const off = listen('cambio-disco', (e) => callback(e.payload));
    return () => off.then((f) => f());
  },

  // Búsqueda: [ruta, línea, texto]
  search: (texto) => invoke('buscar_texto', { texto }),
  todos: () => invoke('buscar_pendientes'),

  // Git
  gitStatus: () => invoke('git_estado'),
  gitDiff: (ruta) => invoke('git_diff', { ruta }),
  gitCommit: (mensaje) => invoke('git_commit', { mensaje }),

  // Terminal: devuelve cómo escribirle, cambiar su tamaño y detenerla
  async runCommand(comando, { folder, rows, cols, onData, onEnd }) {
    const salida = new Channel((bytes) => onData(new Uint8Array(bytes)));
    const fin = new Channel(onEnd);
    const id = await invoke('term_ejecutar', { comando, carpeta: folder, filas: rows, columnas: cols, salida, fin });
    return {
      write: (datos) => invoke('term_escribir', { id, datos }),
      resize: (filas, columnas) => invoke('term_tamano', { id, filas, columnas }),
      stop: () => invoke('term_detener', { id }),
    };
  },
  /** → [ruta completa, cómo mostrarla] */
  changeFolder: (desde, destino) => invoke('term_carpeta', { desde, destino }),
  completePath: (desde, parcial, soloCarpetas) => invoke('term_completar', { desde, parcial, soloCarpetas }),

  // rust-analyzer ('lsp') y depurador ('dap'). onMessage(null) avisa que se cerró.
  async startServer(tipo, onMessage) {
    const id = await invoke('servidor_iniciar', { tipo, mensajes: new Channel(onMessage) });
    return {
      send: (mensaje) => invoke('servidor_enviar', { id, mensaje: JSON.stringify(mensaje) }),
      close: () => invoke('servidor_cerrar', { id }),
    };
  },
  buildForDebug: (paquete, onLine) => invoke('compilar_para_depurar', { paquete, avance: new Channel(onLine) }),

  // Ventana: ask() devuelve true si se puede cerrar ya
  async guardClose(ask) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return getCurrentWindow().onCloseRequested((e) => { if (!ask()) e.preventDefault(); });
  },
  closeWindow: async () => (await import('@tauri-apps/api/window')).getCurrentWindow().destroy(),
};

export const backend = '__TAURI_INTERNALS__' in window ? desktop : simulated;
