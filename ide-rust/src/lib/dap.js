// Cliente mínimo del protocolo de depuración (DAP) para gdb.
import { backend } from '../services/backend';

export class Debug {
  constructor(root, { onStop, onEnd, onOutput }) {
    this.root = root.replace(/\\/g, '/');
    this.on = { onStop, onEnd, onOutput };
    this.pending = new Map();
    this.seq = 1;
    this.ended = false;
    this.initialized = new Promise((r) => { this.markInitialized = r; });
  }

  /** breakpoints: { ruta: [línea desde 0] } */
  async start(program, breakpoints) {
    this.server = await backend.startServer('dap', (m) => this.receive(m));
    await this.request('initialize', { clientID: 'rusty', adapterID: 'gdb', linesStartAt1: true, columnsStartAt1: true, pathFormat: 'path' });
    const launch = this.request('launch', { program, cwd: this.root });
    launch.catch((e) => { this.on.onOutput(e.message); this.end(); });
    await this.initialized;
    for (const [path, lines] of Object.entries(breakpoints)) {
      await this.request('setBreakpoints', { source: { path: `${this.root}/${path}` }, breakpoints: lines.map((i) => ({ line: i + 1 })) });
    }
    await this.request('configurationDone');
  }

  request(command, args) {
    const seq = this.seq++;
    return new Promise((resolve, reject) => {
      this.pending.set(seq, { resolve, reject });
      this.server.send({ seq, type: 'request', command, arguments: args }).catch(reject);
    });
  }

  receive(m) {
    if (m === null) { if (!this.ended) this.on.onOutput('gdb se cerró'); return this.end(); }
    if (m.type === 'response') {
      const wait = this.pending.get(m.request_seq);
      this.pending.delete(m.request_seq);
      if (m.success) wait?.resolve(m.body); else wait?.reject(new Error(m.message || 'El depurador rechazó la orden'));
    } else if (m.event === 'initialized') this.markInitialized();
    else if (m.event === 'output' && m.body.category !== 'telemetry' && !/^(No source file named|Breakpoint \d+ \()/.test(m.body.output)) this.on.onOutput(m.body.output.replace(/\n$/, ''));
    else if (m.event === 'stopped') this.stopped(m.body).catch((e) => this.on.onOutput(e.message));
    else if (m.event === 'terminated' || m.event === 'exited') this.end();
  }

  async stopped({ threadId, reason }) {
    this.thread = threadId;
    const { stackFrames } = await this.request('stackTrace', { threadId, startFrame: 0, levels: 40 });
    // Primer punto de la pila que sea código del proyecto
    const prefix = this.root.toLowerCase() + '/';
    const inside = (f) => f.source?.path?.replace(/\\/g, '/').toLowerCase().startsWith(prefix);
    const frame = stackFrames.find(inside);
    if (!frame) return reason === 'step' ? this.resume('stepOut') : this.resume('continue');
    const { scopes } = await this.request('scopes', { frameId: frame.id });
    const vars = [];
    for (const s of scopes.filter((x) => !/regist|global/i.test(x.name))) {
      vars.push(...await this.children(s.variablesReference));
    }
    this.on.onStop({ p: frame.source.path.replace(/\\/g, '/').slice(prefix.length), i: frame.line - 1, vars });
  }

  /** Contenido de una variable: { name, value, type, ref }; ref > 0 si se puede desplegar */
  async children(ref) {
    const { variables } = await this.request('variables', { variablesReference: ref, start: 0, count: 200 });
    return variables.map((v) => ({ name: v.name, value: String(v.value ?? '').slice(0, 200), type: v.type ?? '', ref: v.variablesReference }));
  }

  /** 'continue' | 'next' | 'stepOut' */
  resume(command) { return this.request(command, { threadId: this.thread }).catch((e) => this.on.onOutput(e.message)); }

  end() {
    if (this.ended) return;
    this.ended = true;
    this.pending.clear();
    this.server?.close();
    this.on.onEnd();
  }
}
