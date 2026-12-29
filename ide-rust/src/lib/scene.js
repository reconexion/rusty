// Editor de escena: nodos al estilo Godot, dibujo 2D y 3D en canvas y código Rust.
export const TYPES = {
  '2d': ['Node2D', 'Sprite2D', 'CollisionShape2D', 'Area2D', 'Camera2D', 'Label'],
  '3d': ['Node3D', 'Cubo', 'Esfera', 'Plano', 'CharacterBody3D', 'RigidBody3D', 'Camera3D', 'DirectionalLight3D'],
};

export function createNode(dim, type, id, parent = null) {
  const color = { Sprite2D: '#4f9dde', Area2D: '#b36be0', CollisionShape2D: '#46c7c7', Label: '#e8e8e8', Cubo: '#c0705a', Esfera: '#5a9ac0', Plano: '#5d8f52', CharacterBody3D: '#e0b04f', RigidBody3D: '#a06bd0' }[type] || '#9aa3ad';
  const scale = dim === '2d' ? { sx: 1, sy: 1, sz: 1 } : type === 'Plano' ? { sx: 6, sy: 1, sz: 6 } : { sx: 1, sy: 1, sz: 1 };
  return { id, parent, type, name: `${type}${id}`, x: 0, y: 0, z: 0, rot: 0, ...scale, color, visible: true };
}

export const DEFAULT_SCENE = {
  '2d': [
    { ...createNode('2d', 'Sprite2D', 1), name: 'Jugador', x: -80, y: 20 },
    { ...createNode('2d', 'CollisionShape2D', 2, 1), name: 'Colision' },
    { ...createNode('2d', 'Camera2D', 3, 1), name: 'Camara' },
    { ...createNode('2d', 'Area2D', 4), name: 'Meta', x: 140, y: -40 },
    { ...createNode('2d', 'Label', 5), name: 'Puntos', x: -150, y: -110 },
  ],
  '3d': [
    { ...createNode('3d', 'Plano', 1), name: 'Suelo' },
    { ...createNode('3d', 'CharacterBody3D', 2), name: 'Heroe', y: 0.8 },
    { ...createNode('3d', 'Cubo', 3), name: 'Caja', x: 2, y: 0.5, z: -1 },
    { ...createNode('3d', 'Esfera', 4), name: 'Pelota', x: -2, y: 0.5, z: 1 },
    { ...createNode('3d', 'Camera3D', 5), name: 'Camara', x: 0, y: 2.5, z: 3.5 },
    { ...createNode('3d', 'DirectionalLight3D', 6), name: 'Sol', x: -2.5, y: 3, z: -2 },
  ],
};

// La posición de un hijo es relativa a su padre
export function worldPosition(nodes, node) {
  const p = { x: node.x, y: node.y, z: node.z };
  let current = node;
  while (current.parent != null) {
    current = nodes.find((n) => n.id === current.parent);
    if (!current) break;
    p.x += current.x; p.y += current.y; p.z += current.z;
  }
  return p;
}

export function draw2D(g, w, h, nodes, selected, view) {
  const { zoom, panX, panY } = view, cx = w / 2 + panX, cy = h / 2 + panY, hits = [];
  g.fillStyle = '#1e2128'; g.fillRect(0, 0, w, h);
  const step = 40 * zoom;
  g.strokeStyle = '#ffffff12'; g.lineWidth = 1; g.beginPath();
  for (let x = ((cx % step) + step) % step; x < w; x += step) { g.moveTo(x, 0); g.lineTo(x, h); }
  for (let y = ((cy % step) + step) % step; y < h; y += step) { g.moveTo(0, y); g.lineTo(w, y); }
  g.stroke();
  g.strokeStyle = '#e0605080'; g.beginPath(); g.moveTo(0, cy); g.lineTo(w, cy); g.stroke();
  g.strokeStyle = '#60c06080'; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, h); g.stroke();
  for (const n of nodes) {
    if (!n.visible) continue;
    const p = worldPosition(nodes, n), x = cx + p.x * zoom, y = cy + p.y * zoom;
    const bw = 56 * n.sx * zoom, bh = 56 * n.sy * zoom;
    g.save(); g.translate(x, y); g.rotate((n.rot * Math.PI) / 180);
    g.fillStyle = n.color; g.strokeStyle = n.color; g.lineWidth = 2;
    if (n.type === 'Sprite2D') { g.fillRect(-bw / 2, -bh / 2, bw, bh); g.fillStyle = '#0008'; g.fillRect(-bw / 4, -bh / 5, bw / 8, bh / 8); g.fillRect(bw / 8, -bh / 5, bw / 8, bh / 8); }
    else if (n.type === 'CollisionShape2D') { g.setLineDash([6, 4]); g.strokeRect(-bw * 0.65, -bh * 0.65, bw * 1.3, bh * 1.3); }
    else if (n.type === 'Area2D') { g.globalAlpha = 0.3; g.beginPath(); g.ellipse(0, 0, bw * 0.7, bh * 0.7, 0, 0, 7); g.fill(); g.globalAlpha = 1; g.stroke(); }
    else if (n.type === 'Camera2D') { g.strokeRect(-160 * zoom * n.sx, -90 * zoom * n.sy, 320 * zoom * n.sx, 180 * zoom * n.sy); }
    else if (n.type === 'Label') { g.font = `${20 * zoom * n.sy}px sans-serif`; g.textAlign = 'center'; g.fillText(n.name, 0, 6 * zoom); }
    else { g.beginPath(); g.moveTo(-10, 0); g.lineTo(10, 0); g.moveTo(0, -10); g.lineTo(0, 10); g.stroke(); }
    if (n.id === selected) { g.setLineDash([]); g.strokeStyle = '#ffb020'; g.strokeRect(-bw / 2 - 4, -bh / 2 - 4, bw + 8, bh + 8); }
    g.restore();
    hits.push({ id: n.id, x, y, r: Math.max(14, (Math.min(bw, bh) / 2) || 14) });
  }
  return hits;
}

const CUBE = { v: [...Array(8)].map((_, i) => [i & 4 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 1 ? 0.5 : -0.5]), f: [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] };
function lathe(profile, sides) {
  const v = [], f = [];
  for (const [r, y] of profile) for (let i = 0; i < sides; i++) v.push([Math.cos((i / sides) * 6.283) * r, y, Math.sin((i / sides) * 6.283) * r]);
  for (let k = 0; k < profile.length - 1; k++) for (let i = 0; i < sides; i++) {
    const a = k * sides + i, b = k * sides + ((i + 1) % sides);
    f.push([a, b, b + sides, a + sides]);
  }
  return { v, f };
}
const MESHES = {
  Cubo: CUBE, RigidBody3D: CUBE,
  Plano: { v: [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]], f: [[0, 1, 2, 3]] },
  Esfera: lathe([[0.01, -0.5], [0.35, -0.36], [0.5, 0], [0.35, 0.36], [0.01, 0.5]], 12),
  CharacterBody3D: lathe([[0.01, -0.8], [0.35, -0.6], [0.35, 0.6], [0.01, 0.8]], 10),
};

export function draw3D(g, w, h, nodes, selected, view) {
  const { yaw, pitch, dist } = view, focal = h * 1.3, hits = [], polys = [];
  const project = (x, y, z) => {
    const X = x * Math.cos(yaw) - z * Math.sin(yaw), Z = x * Math.sin(yaw) + z * Math.cos(yaw);
    const Y = y * Math.cos(pitch) - Z * Math.sin(pitch), D = y * Math.sin(pitch) + Z * Math.cos(pitch);
    const k = focal / Math.max(0.5, dist - D);
    return [w / 2 + X * k, h / 2 - Y * k, D, k];
  };
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#3a4252'); sky.addColorStop(1, '#1c1f26');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const line = (a, b, color) => { const p = project(...a), q = project(...b); g.strokeStyle = color; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); };
  g.lineWidth = 1;
  for (let i = -6; i <= 6; i++) { line([i, 0, -6], [i, 0, 6], i ? '#ffffff18' : '#60a0e0'); line([-6, 0, i], [6, 0, i], i ? '#ffffff18' : '#e06050'); }
  const icons = [];
  for (const n of nodes) {
    if (!n.visible) continue;
    const p = worldPosition(nodes, n), mesh = MESHES[n.type], center = project(p.x, p.y, p.z);
    hits.push({ id: n.id, x: center[0], y: center[1], r: Math.max(14, mesh ? center[3] * 0.45 * Math.min(n.sx, n.sz, 1.5) : 14), flat: n.type === 'Plano' });
    if (!mesh) { icons.push([n, center]); continue; }
    const a = (n.rot * Math.PI) / 180;
    const pts = mesh.v.map(([x, y, z]) => {
      const px = x * n.sx, pz = z * n.sz;
      return project(p.x + px * Math.cos(a) - pz * Math.sin(a), p.y + y * n.sy, p.z + px * Math.sin(a) + pz * Math.cos(a));
    });
    mesh.f.forEach((face, i) => {
      const q = face.map((k) => pts[k]);
      polys.push({ q, color: n.color, shade: 0.65 + (i % 6) * 0.09, depth: n.type === 'Plano' ? -1e3 : q.reduce((s, v) => s + v[2], 0) / q.length, selected: n.id === selected });
    });
  }
  polys.sort((a, b) => a.depth - b.depth);
  for (const { q, color, shade, selected: on } of polys) {
    const n = parseInt(color.slice(1), 16);
    g.fillStyle = `rgb(${[16, 8, 0].map((s) => Math.min(255, ((n >> s) & 255) * shade)).join()})`;
    g.beginPath(); q.forEach((v, i) => (i ? g.lineTo(v[0], v[1]) : g.moveTo(v[0], v[1]))); g.closePath(); g.fill();
    g.strokeStyle = on ? '#ffb020' : '#00000030'; g.lineWidth = on ? 1.5 : 1; g.stroke();
  }
  for (const [n, [x, y]] of icons) {
    g.strokeStyle = n.id === selected ? '#ffb020' : n.type === 'DirectionalLight3D' ? '#ffe066' : '#cfd6df';
    g.lineWidth = 2; g.beginPath();
    if (n.type === 'Camera3D') { g.rect(x - 11, y - 7, 16, 14); g.moveTo(x + 5, y); g.lineTo(x + 13, y - 7); g.lineTo(x + 13, y + 7); g.closePath(); }
    else if (n.type === 'DirectionalLight3D') { g.arc(x, y, 6, 0, 7); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); } }
    else { g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.moveTo(x, y - 9); g.lineTo(x, y + 9); }
    g.stroke();
  }
  return hits;
}

const num = (v) => (Number.isInteger(+v) ? `${v}.0` : `${+(+v).toFixed(3)}`);
export function sceneToRust(dim, nodes) {
  const lines = nodes.map((n) => {
    const pos = dim === '2d' ? `.posicion_2d(${num(n.x)}, ${num(n.y)})` : `.posicion(${num(n.x)}, ${num(n.y)}, ${num(n.z)})`;
    const parent = nodes.find((p) => p.id === n.parent);
    return `    escena.agregar(Nodo::nuevo("${n.name}", "${n.type}")${pos}.rotacion(${num(n.rot)}).escala(${num(n.sx)}, ${num(n.sy)}, ${num(n.sz)}).color(0x${n.color.slice(1)})${n.visible ? '' : '.oculto()'}${parent ? `.hijo_de("${parent.name}")` : ''});`;
  });
  return `// Generado por el editor de escena (${dim.toUpperCase()}).
// Para usarla: \`mod escena;\` en main.rs, \`let mut e = escena::crear_escena_${dim}();\`
// y en cada cuadro \`e.actualizar(m.dt); e.dibujar(m);\`
use motor::escena::{Escena, Nodo};

pub fn crear_escena_${dim}() -> Escena {
    let mut escena = Escena::nueva();
${lines.join('\n')}
    escena
}
`;
}
