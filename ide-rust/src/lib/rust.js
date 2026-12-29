// Utilidades de Rust de la versión web. En la app de escritorio, rust-analyzer reemplaza problems() y suggest().
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function highlight(text) {
  const re = /(\/\/.*)|("[^"]*")|\b(use|fn|let|mut|pub|struct|impl|if|move|self|Self)\b|\b(\d+(?:\.\d+)?)\b|\b([A-Z]\w*|u32|str)\b/g;
  let out = '', last = 0, m;
  while ((m = re.exec(text))) {
    out += esc(text.slice(last, m.index));
    last = re.lastIndex;
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'k' : m[4] ? 'n' : 't';
    out += `<span class="${cls}">${esc(m[0])}</span>`;
  }
  return out + esc(text.slice(last));
}

export function problems(path, src = '') {
  const out = [], stack = [], pair = { ')': '(', ']': '[', '}': '{' };
  if (!path.endsWith('.rs')) return out;
  src.split('\n').forEach((line, i) => {
    const s = line.replace(/\/\/.*$/, '').replace(/"(\\.|[^"\\])*"/g, '""');
    if ((s.match(/"/g) || []).length % 2) out.push([i, 'Cadena sin cerrar']);
    for (const c of s) {
      if ('([{'.includes(c)) stack.push([c, i]);
      else if (pair[c]) {
        if (stack.at(-1)?.[0] === pair[c]) stack.pop();
        else out.push([i, `Sobra «${c}»`]);
      }
    }
    if (/^\s*let\s/.test(s) && !/[;{([,]\s*$/.test(s)) out.push([i, 'Falta «;» al final']);
  });
  for (const [c, i] of stack) out.push([i, `Falta cerrar «${c}»`]);
  return out.sort((a, b) => a[0] - b[0]);
}

export function suggestions(word, files) {
  if (word.length < 2) return [];
  const words = new Set(['fn', 'let', 'mut', 'struct', 'impl', 'match', 'return', 'println!', 'Vec', 'String',
    ...(Object.values(files).join(' ').match(/[A-Za-z_]\w{2,}/g) || [])]);
  return [...words].filter((w) => w.startsWith(word) && w !== word).slice(0, 6);
}

// Modelo 3D y animación que usa una línea de código (o null)
export function modelOfLine(line) {
  if (!/(cargar|dibujar|animar)\(/.test(line)) return null;
  const glb = line.match(/"([^"]+\.glb)"/);
  const path = glb ? glb[1] : /auto/.test(line) ? 'autos/compacto.glb' : /heroe/.test(line) ? 'personajes/heroe.glb' : null;
  return path && { path, anim: line.match(/animar\("(\w+)"\)/)?.[1] || 'quieto' };
}
