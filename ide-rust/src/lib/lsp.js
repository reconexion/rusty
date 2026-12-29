// Cliente mínimo de rust-analyzer: errores, autocompletado, ayuda e ir a la definición.
import { backend } from '../services/backend';

const toUri = (root, path) => 'file:///' + `${root.replace(/\\/g, '/')}/${path}`.split('/').map(encodeURIComponent).join('/').replace('%3A', ':');
const plainPath = (uri) => decodeURIComponent(uri).replace(/^file:\/\/\//, '');

const PHASES = [[/fetching/i, 'Leyendo dependencias'], [/build|compil/i, 'Preparando dependencias'], [/proc-?macro/i, 'Cargando macros'], [/root/i, 'Leyendo archivos'], [/index|cache/i, 'Analizando el código'], [/check|clippy/i, 'Buscando errores']];

export class RustAnalyzer {
  constructor(root, { onDiagnostics, onStatus }) {
    this.root = root;
    this.prefix = root.replace(/\\/g, '/').toLowerCase() + '/';
    this.docs = new Map(); // ruta → { version, text }
    this.pending = new Map();
    this.nextId = 1;
    this.ready = false;
    this.closed = false;
    this.on = { onDiagnostics, onStatus };
  }

  async start() {
    this.on.onStatus('rust-analyzer: iniciando');
    this.server = await backend.startServer('lsp', (m) => this.receive(m));
    if (this.closed) return this.server.close();
    const uri = toUri(this.root, '').replace(/\/$/, '');
    await this.request('initialize', {
      processId: null, rootUri: uri, workspaceFolders: [{ uri, name: 'proyecto' }],
      capabilities: {
        experimental: { serverStatusNotification: true },
        general: { positionEncodings: ['utf-16'] },
        window: { workDoneProgress: true },
        workspace: { configuration: true, workspaceFolders: true, didChangeWatchedFiles: { dynamicRegistration: true } },
        textDocument: {
          synchronization: { didSave: true },
          publishDiagnostics: {},
          completion: { completionItem: { snippetSupport: true, documentationFormat: ['plaintext'], labelDetailsSupport: true } },
          hover: { contentFormat: ['plaintext'] },
          definition: {},
        },
      },
      initializationOptions: this.settings(),
    });
    this.notify('initialized', {});
    this.ready = true;
    for (const [path, doc] of this.docs) this.open(path, doc.text);
  }
  // targetDir propio: revisar no bloquea a `cargo run`
  settings() { return { cargo: { targetDir: true }, check: { command: 'check' }, completion: { fullFunctionSignatures: { enable: false } } }; }

  close() {
    this.closed = true; this.ready = false;
    this.pending.forEach(({ reject }) => reject(new Error('cerrado')));
    this.pending.clear();
    this.server?.close();
  }

  request(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.server.send({ jsonrpc: '2.0', id, method, params }).catch(reject);
    });
  }
  notify(method, params) { this.server.send({ jsonrpc: '2.0', method, params }).catch(() => {}); }

  receive(m) {
    if (m === null) { if (!this.closed) { this.close(); this.on.onStatus('rust-analyzer se cerró'); } return; }
    if (m.id !== undefined && m.method) {
      // Preguntas del servidor
      const result = m.method === 'workspace/configuration' ? m.params.items.map(() => this.settings()) : null;
      this.server.send({ jsonrpc: '2.0', id: m.id, result }).catch(() => {});
    } else if (m.id !== undefined) {
      const wait = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.error) wait?.reject(new Error(m.error.message)); else wait?.resolve(m.result);
    } else if (m.method === 'textDocument/publishDiagnostics') {
      const path = this.pathOf(m.params.uri);
      if (path) this.on.onDiagnostics(path, m.params.diagnostics);
    } else if (m.method === 'experimental/serverStatus') {
      this.quiet = m.params.quiescent;
      if (m.params.health === 'error') this.on.onStatus('rust-analyzer: ' + (m.params.message ?? 'error').split('\n')[0]);
      else if (this.quiet) this.on.onStatus('rust-analyzer: listo');
    } else if (m.method === '$/progress') {
      const { kind, title, percentage } = m.params.value;
      if (title) this.title = PHASES.find(([re]) => re.test(title))?.[1] ?? title;
      if (kind !== 'end') this.on.onStatus(`${this.title ?? 'Analizando'}${percentage ? ` ${percentage}%` : '…'}`);
      else if (this.quiet) this.on.onStatus('rust-analyzer: listo');
    }
  }
  pathOf(uri) {
    const full = plainPath(uri);
    return full.toLowerCase().startsWith(this.prefix) ? full.slice(this.prefix.length) : null;
  }

  // Documentos
  open(path, text) {
    this.docs.set(path, { version: 1, text });
    if (this.ready) this.notify('textDocument/didOpen', { textDocument: { uri: toUri(this.root, path), languageId: 'rust', version: 1, text } });
  }
  /** Cambios sueltos del editor, de atrás hacia adelante para que las posiciones sigan valiendo */
  edit(path, contentChanges) {
    const doc = this.docs.get(path);
    if (doc && this.ready) this.notify('textDocument/didChange', { textDocument: { uri: toUri(this.root, path), version: ++doc.version }, contentChanges });
  }
  /** Anota el texto que el servidor ya tiene gracias a edit() */
  settle(path, text) { const doc = this.docs.get(path); if (doc) doc.text = text; }
  /** Iguala los documentos abiertos con los archivos del IDE */
  sync(files) {
    for (const [path, text] of Object.entries(files)) {
      if (!path.endsWith('.rs')) continue;
      const doc = this.docs.get(path);
      if (!doc) this.open(path, text);
      else if (doc.text !== text) { doc.text = text; this.edit(path, [{ text }]); }
    }
    for (const path of this.docs.keys()) {
      if (path in files) continue;
      this.docs.delete(path);
      if (this.ready) this.notify('textDocument/didClose', { textDocument: { uri: toUri(this.root, path) } });
    }
  }
  saved(path) { if (this.ready && this.docs.has(path)) this.notify('textDocument/didSave', { textDocument: { uri: toUri(this.root, path) } }); }

  at(method, path, position, extra) {
    if (!this.ready || !this.docs.has(path)) return Promise.resolve(null);
    return this.request(method, { textDocument: { uri: toUri(this.root, path) }, position, ...extra }).catch(() => null);
  }
}
