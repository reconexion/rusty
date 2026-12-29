import { useEffect, useRef, useState } from 'react';
import { useIde } from '../context';
import { useStored } from '../lib/store';
import { TYPES, DEFAULT_SCENE, createNode, draw2D, draw3D, sceneToRust } from '../lib/scene';
import { Btn } from '../components/Icon';
import './scene.css';

const TOOLS = [['mover', 'Mover'], ['rotar', 'Rotar'], ['escalar', 'Escalar']];

export function SceneView() {
  const { root, tree, writeFile, openFile } = useIde();
  const [scene, setScene] = useStored('escena:' + root, DEFAULT_SCENE);
  const [dim, setDim] = useStored('escena-dim', '3d');
  const [tool, setTool] = useState('mover');
  const [selected, setSelected] = useState(null);
  const [view2, setView2] = useState({ zoom: 1, panX: 0, panY: 0 });
  const [view3, setView3] = useState({ yaw: 0.6, pitch: 0.5, dist: 11 });
  const [size, setSize] = useState({ w: 600, h: 400 });
  const canvas = useRef(null), box = useRef(null), hits = useRef([]), drag = useRef(null);

  const nodes = scene[dim];
  const node = nodes.find((n) => n.id === selected);
  const setNodes = (fn) => setScene((s) => ({ ...s, [dim]: fn(s[dim]) }));
  const patch = (id, data) => setNodes((list) => list.map((n) => (n.id === id ? { ...n, ...data } : n)));

  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setSize({ w: Math.max(100, e.contentRect.width), h: Math.max(100, e.contentRect.height) }));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const c = canvas.current, ratio = Math.min(2, devicePixelRatio || 1);
    c.width = size.w * ratio; c.height = size.h * ratio;
    const g = c.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    hits.current = (dim === '2d' ? draw2D : draw3D)(g, size.w, size.h, nodes, selected, dim === '2d' ? view2 : view3);
  }, [size, dim, nodes, selected, view2, view3]);
  useEffect(() => {
    const c = canvas.current;
    const wheel = (e) => {
      e.preventDefault();
      const k = e.deltaY > 0 ? 1.1 : 1 / 1.1;
      if (dim === '2d') setView2((v) => ({ ...v, zoom: Math.min(4, Math.max(0.25, v.zoom / k)) }));
      else setView3((v) => ({ ...v, dist: Math.min(30, Math.max(4, v.dist * k)) }));
    };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  }, [dim]);

  const down = (e) => {
    const r = canvas.current.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const under = hits.current.filter((h) => Math.hypot(h.x - x, h.y - y) <= h.r);
    const hit = [...under].reverse().find((h) => !h.flat) || under.at(-1);
    setSelected(hit?.id ?? null);
    drag.current = { x: e.clientX, y: e.clientY, id: hit && !hit.flat ? hit.id : null };
    canvas.current.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    const n = nodes.find((v) => v.id === d.id);
    if (!n) {
      if (dim === '2d') setView2((v) => ({ ...v, panX: v.panX + dx, panY: v.panY + dy }));
      else setView3((v) => ({ ...v, yaw: v.yaw + dx * 0.01, pitch: Math.min(1.45, Math.max(0.08, v.pitch + dy * 0.01)) }));
      return;
    }
    const round = (v) => Math.round(v * 100) / 100;
    if (tool === 'rotar') return patch(n.id, { rot: round(n.rot + dx) });
    if (tool === 'escalar') {
      const k = 1 + (dx - dy) * 0.005;
      return patch(n.id, { sx: round(Math.max(0.1, n.sx * k)), sy: round(Math.max(0.1, n.sy * k)), sz: round(Math.max(0.1, n.sz * k)) });
    }
    if (dim === '2d') return patch(n.id, { x: round(n.x + dx / view2.zoom), y: round(n.y + dy / view2.zoom) });
    const k = view3.dist / (size.h * 1.3);
    if (e.shiftKey) return patch(n.id, { y: round(n.y - dy * k) });
    const X = dx * k, Z = (dy * k) / Math.max(0.3, Math.sin(view3.pitch));
    patch(n.id, { x: round(n.x + X * Math.cos(view3.yaw) + Z * Math.sin(view3.yaw)), z: round(n.z - X * Math.sin(view3.yaw) + Z * Math.cos(view3.yaw)) });
  };

  const nextId = () => Math.max(0, ...nodes.map((n) => n.id)) + 1;
  const add = (type) => {
    const n = createNode(dim, type, nextId(), selected);
    setNodes((list) => [...list, n]); setSelected(n.id);
  };
  const duplicate = () => {
    if (!node) return;
    const id = nextId();
    setNodes((list) => [...list, { ...node, id, name: node.name + '_copia', x: node.x + (dim === '2d' ? 30 : 1) }]); setSelected(id);
  };
  const remove = () => {
    if (!node) return;
    setNodes((list) => {
      const gone = new Set([node.id]);
      list.forEach((n) => { if (gone.has(n.parent)) gone.add(n.id); });
      return list.filter((n) => !gone.has(n.id));
    });
    setSelected(null);
  };
  const exportRust = async () => {
    const path = tree.some((t) => t[0] === 'juego/src') ? 'juego/src/escena.rs' : 'src/escena.rs';
    if (await writeFile(path, sceneToRust(dim, nodes))) openFile(path);
  };

  const branch = (parent, level) => nodes.filter((n) => n.parent === parent).flatMap((n) => [
    <div key={n.id} className={`node${n.id === selected ? ' on' : ''}`} style={{ paddingLeft: 6 + level * 14 }}>
      <button onClick={() => setSelected(n.id)}><b>{n.name}</b><small>{n.type}</small></button>
      <button aria-label={`Visibilidad de ${n.name}`} title="Mostrar u ocultar" onClick={() => patch(n.id, { visible: !n.visible })}>{n.visible ? '◉' : '○'}</button>
    </div>,
    ...branch(n.id, level + 1),
  ]);
  const number = (key, label) => (
    <label key={key}>{label}<input type="number" step={dim === '2d' && key !== 'sx' && key !== 'sy' ? 1 : 0.1} value={node[key]} onChange={(e) => patch(node.id, { [key]: +e.target.value })} /></label>
  );

  return (
    <div className="scene">
      <div className="tools">
        {['2d', '3d'].map((d) => <button key={d} className={dim === d ? 'on' : ''} onClick={() => { setDim(d); setSelected(null); }}>{d.toUpperCase()}</button>)}
        {TOOLS.map(([k, label]) => <button key={k} className={tool === k ? 'on' : ''} onClick={() => setTool(k)}>{label}</button>)}
        <select aria-label="Agregar nodo" value="" onChange={(e) => add(e.target.value)}>
          <option value="" disabled>+ Nodo</option>
          {TYPES[dim].map((t) => <option key={t}>{t}</option>)}
        </select>
        <Btn icon="braces" onClick={exportRust}>Crear código Rust</Btn>
      </div>
      <div className="scene-body">
        <div className="scene-panel">
          <h4>Escena</h4>
          {branch(null, 0)}
        </div>
        <div className="scene-view" ref={box}>
          <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} aria-label={`Vista ${dim}`} />
          <span className="hint">{dim === '2d' ? 'Arrastra el fondo para moverte · rueda: zoom' : 'Arrastra el fondo para girar · Shift: subir o bajar · rueda: zoom'}</span>
        </div>
        <div className="scene-panel">
          <h4>Inspector</h4>
          {!node && <p>Selecciona un nodo.</p>}
          {node && (
            <>
              <label>Nombre<input value={node.name} onChange={(e) => patch(node.id, { name: e.target.value.replace(/["\\]/g, '') })} /></label>
              {number('x', 'Posición X')}{number('y', 'Posición Y')}{dim === '3d' && number('z', 'Posición Z')}
              {number('rot', 'Rotación')}
              {number('sx', 'Escala X')}{number('sy', 'Escala Y')}{dim === '3d' && number('sz', 'Escala Z')}
              <label>Color<input type="color" value={node.color} onChange={(e) => patch(node.id, { color: e.target.value })} /></label>
              <div className="row"><button onClick={duplicate}>Duplicar</button><button onClick={remove}>Borrar</button></div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
