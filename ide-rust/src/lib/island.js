export function makeIsland(seed) {
  let n = 2166136261;
  for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  const rnd = () => { n = (Math.imul(n ^ (n >>> 15), 2246822507) + 1831565813) | 0; return (n >>> 0) / 4294967296; };
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 420;
  const g = canvas.getContext('2d');
  g.fillStyle = '#24486b'; g.fillRect(0, 0, 640, 420);
  const pts = Array.from({ length: 18 }, () => 0.72 + rnd() * 0.38);
  const blob = (s, color) => {
    g.fillStyle = color; g.beginPath();
    pts.forEach((r, i) => { const a = (i / 18) * 6.283; g[i ? 'lineTo' : 'moveTo'](320 + Math.cos(a) * 250 * r * s, 210 + Math.sin(a) * 165 * r * s); });
    g.closePath(); g.fill();
  };
  blob(1, '#d9c38a'); blob(0.9, '#5d8f52');
  g.strokeStyle = '#3a3d42'; g.lineWidth = 14;
  for (const y of [150, 260]) { g.beginPath(); g.moveTo(170, y); g.lineTo(470, y); g.stroke(); }
  for (const x of [230, 410]) { g.beginPath(); g.moveTo(x, 110); g.lineTo(x, 310); g.stroke(); }
  for (let i = 0; i < 34; i++) {
    const x = 180 + rnd() * 265, y = 115 + rnd() * 180;
    if (Math.abs(y - 150) < 22 || Math.abs(y - 260) < 22 || Math.abs(x - 230) < 22 || Math.abs(x - 410) < 22) continue;
    const s = 10 + rnd() * 14;
    g.fillStyle = '#0005'; g.fillRect(x - s / 2 + 4, y - s / 2 + 4, s, s);
    g.fillStyle = ['#b9bec5', '#8f969f', '#a8705c', '#6f8199'][(rnd() * 4) | 0];
    g.fillRect(x - s / 2, y - s / 2, s, s);
  }
  return canvas;
}
