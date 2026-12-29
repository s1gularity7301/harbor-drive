// Painted detail for people: a sheet of faces (drawn as an overlay on the skin
// colour) and a tileable normal map of creased, woven cloth.
import * as THREE from 'three';
import { rng } from '../core/math.js';
import { FACE } from './heads.js';

const CELL = 256;
// age 0..1 deepens the lines; lash, brow and lip shape the rest.
const FACES = [
  { iris: '#2a1a10', brow: 1, browColor: '#17110d', lash: 0.7, lip: '#a8645a', lipA: 0.42, age: 0.05, beard: 0.1 },
  { iris: '#2a1a10', brow: 1.15, browColor: '#1c1612', lash: 0.65, lip: '#9a5e54', lipA: 0.4, age: 0.4, beard: 0.3, narrow: 0.88 },
  { iris: '#33200f', brow: 0.62, browColor: '#2a1c14', lash: 1.5, lip: '#b8484c', lipA: 0.62, age: 0, blush: 0.22, shadow: 0.25 },
  { iris: '#2c1c12', brow: 0.7, browColor: '#241913', lash: 1.2, lip: '#ad5450', lipA: 0.5, age: 0.32, blush: 0.14, shadow: 0.15, narrow: 0.92 },
  { iris: '#22150c', brow: 0.6, browColor: '#1d1410', lash: 0.9, lip: '#bb6860', lipA: 0.48, age: 0, blush: 0.3, big: 1.14 },
  { iris: '#2a2119', brow: 1.1, browColor: '#8c8781', lash: 0.45, lip: '#94665c', lipA: 0.36, age: 1, beard: 0.16, narrow: 0.74 },
  { iris: '#2a1d14', brow: 0.55, browColor: '#7d756e', lash: 0.6, lip: '#a2625a', lipA: 0.42, age: 0.95, blush: 0.12, narrow: 0.76 },
  { iris: '#2a1a10', brow: 0.9, browColor: '#17110d', lash: 0.8, lip: '#a8645a', lipA: 0.42, age: 0.1, beard: 0.05 },
];

export function createFaces(anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * 8;
  canvas.height = CELL * 2;
  const g = canvas.getContext('2d');
  const px = CELL / FACE.size;
  FACES.forEach((face, i) => { for (const shut of [0, 1]) paintFace(g, face, i * CELL, shut * CELL, px, shut); });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = anisotropy;
  return t;
}

// Drawn in face metres: x to the figure's left, y up, eyes at the origin.
function paintFace(g, f, ox, oy, px, shut) {
  g.save();
  g.beginPath(); g.rect(ox, oy, CELL, CELL); g.clip();
  g.translate(ox - FACE.x0 * px, oy + CELL + FACE.y0 * px);
  g.scale(px, -px);
  g.lineCap = g.lineJoin = 'round';
  const age = f.age, soft = (x, y, rx, ry, color, a) => {
    g.save();
    g.translate(x, y); g.scale(rx, ry);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    r.addColorStop(0, color); r.addColorStop(1, `${color}00`);
    g.globalAlpha = a; g.fillStyle = r;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  const line = (color, a, w, ...pts) => {
    g.globalAlpha = a; g.strokeStyle = color; g.lineWidth = w;
    g.beginPath(); g.moveTo(pts[0], pts[1]);
    if (pts.length === 6) g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); else g.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
    g.stroke();
  };
  // Warm cheeks, nose and lids, cooler round the mouth.
  for (const s of [-1, 1]) {
    soft(s * 0.044, -0.03, 0.026, 0.02, '#d0604e', 0.13 + (f.blush ?? 0.05));
    soft(s * 0.031, 0.0, 0.024, 0.016, '#7a4336', 0.32 + age * 0.12);
    if (f.shadow) soft(s * 0.032, 0.007, 0.018, 0.007, '#8d4a45', f.shadow);
  }
  soft(0, -0.03, 0.015, 0.012, '#c25846', 0.16);
  soft(0, -0.041, 0.016, 0.006, '#5b2c22', 0.28);
  if (f.beard) { soft(0, -0.075, 0.05, 0.034, '#3c3836', f.beard); soft(0, -0.045, 0.026, 0.007, '#3c3836', f.beard); }
  for (const s of [-1, 1]) {
    const w = 0.0142 * (f.big ?? 1), h = 0.0056 * (f.narrow ?? 1) * (f.big ?? 1), x = s * 0.0312;
    const lid = () => {
      g.beginPath();
      g.moveTo(x - s * w, -0.0014);
      g.bezierCurveTo(x - s * w * 0.5, h * 1.35, x + s * w * 0.45, h * 1.5, x + s * w, 0.0018);
      g.bezierCurveTo(x + s * w * 0.5, -h * 1.05, x - s * w * 0.45, -h * 1.1, x - s * w, -0.0014);
    };
    if (!shut) {
      g.save();
      lid();
      g.globalAlpha = 1; g.fillStyle = '#e4dcd3'; g.fill();
      g.clip();
      g.fillStyle = f.iris;
      g.beginPath(); g.ellipse(x, 0.0006, 0.0063 * (f.big ?? 1), 0.0063 * (f.big ?? 1), 0, 0, 7); g.fill();
      g.fillStyle = '#050403';
      g.beginPath(); g.arc(x, 0.0006, 0.0028, 0, 7); g.fill();
      g.globalAlpha = 0.35; g.fillStyle = '#1b0f0a';
      g.fillRect(x - 0.02, h * 0.45, 0.04, 0.006);
      g.globalAlpha = 0.9; g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(x + 0.0022, 0.0027, 0.00115, 0, 7); g.fill();
      g.restore();
      line('#120b08', 0.92, 0.0011 + 0.0007 * f.lash, x - s * w, -0.0014, x - s * w * 0.5, h * 1.35, x + s * w * 0.45, h * 1.5, x + s * w * 1.05, 0.0016);
      line('#5e3428', 0.4, 0.0009, x - s * w * 0.8, -0.0026, x - s * w * 0.3, -h * 1.1, x + s * w * 0.4, -h * 1.05, x + s * w, 0.0012);
    } else line('#1c100b', 0.85, 0.0014 + 0.0005 * f.lash, x - s * w, -0.0014, x - s * w * 0.4, -h * 0.8, x + s * w * 0.4, -h * 0.75, x + s * w, 0.0005);
    line('#6a3a2d', 0.45, 0.001, x - s * w * 0.85, h * 1.2, x - s * w * 0.3, h * 2.4, x + s * w * 0.5, h * 2.4, x + s * w * 1.1, h * 0.9);
    // Brows, in short strokes.
    for (let k = 0; k < 16; k++) {
      const t = k / 15, bx = s * (0.0125 + t * 0.0345), by = 0.0185 + 0.0055 * Math.sin(Math.min(1, t * 1.35) * 2.1) - 0.003 * t - age * 0.001;
      line(f.browColor, 0.55, 0.0017 * f.brow * (1 - 0.55 * t), bx, by - 0.0012 * f.brow, bx + s * 0.002, by, bx + s * 0.0045, by + 0.0012 * (1 - t));
    }
    if (age > 0.2) {
      line('#6e4030', 0.36 * age, 0.0012, s * 0.017, -0.026, s * 0.028, -0.036, s * 0.0315, -0.052);
      line('#6e4030', 0.3 * age, 0.0009, x - s * 0.012, -0.0085, x, -0.0135, x + s * 0.013, -0.0085);
      for (const d of [-0.004, 0, 0.004]) line('#6e4030', 0.28 * age, 0.0007, x + s * 0.0165, d * 0.6, x + s * 0.021, d * 1.4, x + s * 0.026, d * 2.4);
    }
    soft(s * 0.0072, -0.034, 0.0036, 0.0022, '#2c120c', 0.75);
  }
  if (age > 0.3) for (const y of [0.034, 0.041]) line('#6e4030', 0.22 * age, 0.0009, -0.03, y, 0, y + 0.003, 0.03, y);
  // Mouth: tinted lips with a dark parting line.
  g.fillStyle = f.lip; g.globalAlpha = f.lipA;
  g.beginPath();
  g.moveTo(-0.0205, -0.0572);
  g.bezierCurveTo(-0.012, -0.0515, -0.004, -0.0492, 0, -0.0512);
  g.bezierCurveTo(0.004, -0.0492, 0.012, -0.0515, 0.0205, -0.0572);
  g.bezierCurveTo(0.011, -0.0672, -0.011, -0.0672, -0.0205, -0.0572);
  g.fill();
  line('#3d1712', 0.72, 0.0011, -0.0212, -0.0568, -0.007, -0.0585, 0.007, -0.0585, 0.0212, -0.0568);
  soft(0, -0.0735, 0.014, 0.004, '#5b2c22', 0.25);
  g.restore();
}

// Loose creases: soft strokes of every length laid over each other. It tiles.
export function createCloth(anisotropy) {
  const n = 256, h = new Float32Array(n * n), random = rng(881);
  for (let i = 0; i < 34; i++) {
    const big = i < 12, cx = random() * n, cy = random() * n, a = random.range(-0.75, 0.75) + (random.chance(0.25) ? 1.4 : 0);
    const half = n * (big ? random.range(0.14, 0.3) : random.range(0.05, 0.13)), width = n * (big ? random.range(0.02, 0.036) : random.range(0.008, 0.016));
    const lift = (big ? 7 : 2.6) * random.range(0.5, 1) * (random.chance(0.3) ? -0.7 : 1), bow = random.range(-0.35, 0.35) / half, c = Math.cos(a), s = Math.sin(a);
    const span = Math.ceil(half + width * 4);
    for (let y = -span; y <= span; y++) {
      for (let x = -span; x <= span; x++) {
        const u = x * c + y * s, v = y * c - x * s + bow * (x * c + y * s) ** 2, e = Math.abs(u) / half;
        if (e >= 1) continue;
        const w = width * (0.6 + 0.6 * e), q = v / w;
        if (q * q > 9) continue;
        const px = (Math.floor(cx) + x + n * 4) % n, py = (Math.floor(cy) + y + n * 4) % n;
        h[py * n + px] += lift * Math.exp(-q * q) * (1 - e * e) ** 2;
      }
    }
  }
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 4;
      const dx = h[j * n + ((i + 1) % n)] - h[j * n + ((i + n - 1) % n)], dy = h[((j + 1) % n) * n + i] - h[((j + n - 1) % n) * n + i];
      const nx = -dx * 0.85, ny = -dy * 0.85, l = 1 / Math.hypot(nx, ny, 1);
      data[o] = (nx * l * 0.5 + 0.5) * 255; data[o + 1] = (ny * l * 0.5 + 0.5) * 255; data[o + 2] = (l * 0.5 + 0.5) * 255; data[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}
