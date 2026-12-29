import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { useIde } from '../context';
import { backend } from '../services/backend';
import { Anims } from './ModelViewer';

export default function GlbViewer({ path, anim }) {
  const { anim: settings } = useIde();
  const [clips, setClips] = useState([]);
  const [act, setAct] = useState(anim);
  const [paused, setPaused] = useState(false);
  const [spin, setSpin] = useState(settings.giro && settings.on);
  const [error, setError] = useState('');
  const canvas = useRef(null), live = useRef({}), scene3d = useRef(null);
  live.current = { paused, spin, settings };

  useEffect(() => { setAct(anim); setPaused(false); }, [anim]);
  useEffect(() => {
    const c = canvas.current;
    const renderer = new THREE.WebGLRenderer({ canvas: c, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1000), pivot = new THREE.Group();
    const sun = new THREE.DirectionalLight('#fff4dd', 2.6);
    sun.position.set(3, 6, 4);
    scene.add(new THREE.HemisphereLight('#dfeaff', '#54504a', 1.8), sun, pivot);
    const s = (scene3d.current = { yaw: 0.6, pitch: 0.3, dist: 1, size: 1, drag: null, mixer: null, clips: [] });
    let raf = 0, last = 0, gone = false;

    backend.readBinary(path).then((bytes) => new GLTFLoader().parseAsync(bytes, '')).then(({ scene: model, animations }) => {
      if (gone) return;
      // Centrado y con tamaño normalizado, sin importar la escala con que se exportó
      const box = new THREE.Box3().setFromObject(model), middle = box.getCenter(new THREE.Vector3());
      const k = 2 / (box.getSize(new THREE.Vector3()).length() || 1);
      model.position.sub(middle); pivot.scale.setScalar(k); pivot.add(model);
      s.mixer = new THREE.AnimationMixer(model); s.clips = animations;
      setClips(animations.map((a, i) => a.name || `animación ${i + 1}`));
    }).catch((e) => !gone && setError('No pude abrir el modelo: ' + (e?.message ?? e)));

    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0, o = live.current;
      last = now;
      if (!o.paused && o.settings.on) { s.mixer?.update(dt * o.settings.m3d); if (o.spin && !s.drag) s.yaw += dt * 0.6; }
      const w = c.clientWidth, h = c.clientHeight;
      if (!w || !h) return;
      const { x, y } = renderer.getSize(new THREE.Vector2());
      if (x !== w || y !== h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
      const d = 3.2 * s.dist;
      camera.position.set(Math.sin(s.yaw) * Math.cos(s.pitch) * d, Math.sin(s.pitch) * d, Math.cos(s.yaw) * Math.cos(s.pitch) * d);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    const wheel = (e) => { e.preventDefault(); s.dist = Math.min(4, Math.max(0.25, s.dist * (e.deltaY > 0 ? 1.1 : 1 / 1.1))); };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      c.removeEventListener('wheel', wheel);
      scene.traverse((o) => { o.geometry?.dispose(); [o.material].flat().forEach((m) => { if (m) { m.map?.dispose(); m.dispose(); } }); });
      renderer.dispose();
    };
  }, [path]);

  useEffect(() => {
    const s = scene3d.current;
    if (!s?.mixer || !clips.length) return;
    const i = Math.max(0, clips.findIndex((n) => n.toLowerCase() === String(act).toLowerCase()));
    const action = s.mixer.clipAction(s.clips[i]);
    s.mixer.stopAllAction();
    action.reset().play();
  }, [clips, act]);

  return (
    <>
      {error && <p className="aviso" style={{ padding: 12 }}>{error}</p>}
      <canvas ref={canvas}
        onPointerDown={(e) => { scene3d.current.drag = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerUp={() => { scene3d.current.drag = null; }}
        onPointerMove={(e) => {
          const s = scene3d.current;
          if (!s.drag) return;
          s.yaw -= (e.clientX - s.drag[0]) * 0.01;
          s.pitch = Math.min(1.5, Math.max(-1.5, s.pitch + (e.clientY - s.drag[1]) * 0.01));
          s.drag = [e.clientX, e.clientY];
        }} />
      <Anims list={clips} act={clips.find((n) => n.toLowerCase() === String(act).toLowerCase()) ?? clips[0]} onAct={(n) => { setAct(n); setPaused(false); }} onPause={() => setPaused(!paused)} onSpin={() => setSpin(!spin)} />
    </>
  );
}
