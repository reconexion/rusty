import { useEffect, useRef, useState } from 'react';
import { useIde } from '../context';
import { makeIsland } from '../lib/island';
import { Btn } from '../components/Icon';

export function IslandEditor() {
  const { seed, setSeed, openFile } = useIde();
  const canvas = useRef(null);
  useEffect(() => { canvas.current.getContext('2d').drawImage(makeIsland(seed), 0, 0); }, [seed]);
  return (
    <>
      <div className="tools">
        Semilla <input id="seed" maxLength={20} aria-label="Semilla de la isla" value={seed} onChange={(e) => setSeed(e.target.value)} />
        <Btn icon="dices" onClick={() => setSeed('isla-' + ((Math.random() * 1e5) | 0))}>Otra isla</Btn>
        <Btn icon="play" onClick={() => openFile('Juego')}>Probar</Btn>
      </div>
      <div className="stage"><canvas ref={canvas} className="map" width="640" height="420" /></div>
    </>
  );
}

export function GameView() {
  const { seed } = useIde();
  const canvas = useRef(null), goal = useRef(null);
  const [speed, setSpeed] = useState(0);
  useEffect(() => {
    const g = canvas.current.getContext('2d'), map = makeIsland(seed), car = { x: 320, y: 210, r: 0 }, keys = {};
    const down = (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; keys[e.key.toLowerCase()] = true; if (e.key.startsWith('Arrow')) e.preventDefault(); };
    const up = (e) => { keys[e.key.toLowerCase()] = false; };
    addEventListener('keydown', down); addEventListener('keyup', up);
    let last = 0, raf = 0;
    const loop = (t) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      let dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
      let dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
      if (dx || dy) goal.current = null;
      else if (goal.current) { dx = goal.current.x - car.x; dy = goal.current.y - car.y; if (Math.hypot(dx, dy) < 4) { goal.current = null; dx = dy = 0; } }
      const len = Math.hypot(dx, dy);
      if (len) { car.r = Math.atan2(dy, dx); car.x = Math.max(90, Math.min(550, car.x + (dx / len) * 130 * dt)); car.y = Math.max(70, Math.min(350, car.y + (dy / len) * 130 * dt)); }
      g.drawImage(map, 0, 0);
      g.save(); g.translate(car.x, car.y); g.rotate(car.r); g.fillStyle = '#d9534f'; g.fillRect(-11, -7, 22, 14); g.fillStyle = '#bfe0ff'; g.fillRect(1, -5, 6, 10); g.restore();
      setSpeed(len ? 47 : 0);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, [seed]);
  return (
    <>
      <div className="tools"><span id="hud">Muévete con WASD, flechas o tocando el mapa · {speed} km/h</span></div>
      <div className="stage">
        <canvas ref={canvas} className="map" width="640" height="420" onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          goal.current = { x: ((e.clientX - r.left) * 640) / r.width, y: ((e.clientY - r.top) * 420) / r.height };
        }} />
      </div>
    </>
  );
}
