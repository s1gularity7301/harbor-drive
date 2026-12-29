// Everything printed on the start structure, on one sheet: the board, the big-catch
// flags, the upright banners, the lamp glass. All names are invented.
import * as THREE from 'three';
import { rng } from '../core/math.js';

const GOTHIC = '"Yu Gothic UI", "Yu Gothic", "Meiryo", "Noto Sans JP", "Microsoft JhengHei", sans-serif';
const BRUSH = '"HGP行書体", "HG行書体", "UD Digi Kyokasho N-B", "Yu Mincho", "MS PMincho", serif';
const LATIN = '"Bahnschrift", "Arial Narrow", "Arial", sans-serif';
const INK = '#13254a', PAPER = '#f1ece0', RED = '#c8321f', SEA = '#1f6fa8', GOLD = '#eab13a';
const W = 2048, H = 1024;

// One line of text fitted to a box; `lean` slants it, `wide` lets it stretch.
function text(g, str, x, y, w, h, { font = GOTHIC, fill = INK, stroke = null, line = 0, lean = 0, wide = 1.15 } = {}) {
  g.save();
  g.font = `700 100px ${font}`;
  const m = g.measureText(str);
  const tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, across = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const ky = h / tall, kx = Math.min(w / (across + Math.abs(lean) * tall), ky * wide), k = Math.min(ky, kx * 1.6);
  g.translate(x + w / 2, y + h / 2);
  g.transform(kx, 0, -lean * kx, k, 0, 0);
  const dx = (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  g.lineJoin = 'round';
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = line / k; g.strokeText(str, dx, dy); }
  g.fillStyle = fill;
  g.fillText(str, dx, dy);
  g.restore();
}

function upright(g, str, x, y, w, h, options) {
  const cell = h / str.length;
  [...str].forEach((c, i) => text(g, c, x, y + cell * (i + 0.07), w, cell * 0.86, options));
}

// Rows of overlapping wave scales, the seigaiha of festival cloth.
function scales(g, x, y, w, h, r, line, ground) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = ground; g.fillRect(x, y, w, h);
  g.strokeStyle = line;
  for (let row = 0, cy = y; cy < y + h + r; cy += r / 2, row++) {
    for (let cx = x - (row & 1 ? r : 0); cx < x + w + r; cx += 2 * r) {
      g.fillStyle = ground;
      g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      for (const f of [0.94, 0.66, 0.38]) { g.lineWidth = r * 0.11; g.beginPath(); g.arc(cx, cy, r * f, 0, 7); g.stroke(); }
    }
  }
  g.restore();
}

// Breaking waves along the foot of a flag.
function swell(g, x, y, w, h, colour, foam) {
  const n = 5, step = w / n;
  g.fillStyle = colour;
  g.beginPath(); g.moveTo(x, y + h);
  for (let i = 0; i < n; i++) {
    const a = x + i * step;
    g.lineTo(a, y + h * 0.55);
    g.quadraticCurveTo(a + step * 0.42, y - h * 0.16, a + step * 0.94, y + h * 0.2);
    g.quadraticCurveTo(a + step * 0.62, y + h * 0.2, a + step * 0.72, y + h * 0.52);
    g.quadraticCurveTo(a + step * 0.86, y + h * 0.7, a + step, y + h * 0.55);
  }
  g.lineTo(x + w, y + h); g.closePath(); g.fill();
  g.strokeStyle = foam; g.lineWidth = Math.max(2, h * 0.06); g.stroke();
}

function bream(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s); g.rotate(-0.25);
  g.fillStyle = RED; g.strokeStyle = PAPER; g.lineWidth = 0.05;
  g.beginPath(); g.moveTo(-1, 0.05);
  g.quadraticCurveTo(-0.5, -0.72, 0.45, -0.2); g.lineTo(0.95, -0.55); g.lineTo(0.82, 0.02); g.lineTo(0.95, 0.5); g.lineTo(0.45, 0.2);
  g.quadraticCurveTo(-0.5, 0.6, -1, 0.05); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = PAPER; g.beginPath(); g.arc(-0.66, -0.1, 0.1, 0, 7); g.fill();
  g.fillStyle = INK; g.beginPath(); g.arc(-0.66, -0.1, 0.05, 0, 7); g.fill();
  for (const c of [-0.36, -0.1, 0.16]) { g.beginPath(); g.arc(c - 0.12, 0, 0.24, -0.9, 0.9); g.stroke(); }
  g.restore();
}

const FLAGS = [
  ['大漁', RED, PAPER, SEA], ['潮凪', PAPER, INK, SEA], ['祝', GOLD, RED, INK],
  ['豊漁', '#1c5fa0', PAPER, '#0f2f5e'], ['海', '#1f8a78', PAPER, INK], ['港', PAPER, RED, INK],
];

export function createPrints(anisotropy, small) {
  const c = document.createElement('canvas'), scale = small ? 0.5 : 1;
  c.width = W * scale; c.height = H * scale;
  const g = c.getContext('2d'), cells = {}, random = rng(716);
  g.scale(scale, scale);
  // `inset` keeps the smaller mip levels from picking up the neighbour.
  const cell = (name, x, y, w, h, draw, inset = 2) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(w, h); g.restore();
    cells[name] = [(x + inset) / W, 1 - (y + h - inset) / H, (x + w - inset) / W, 1 - (y + inset) / H];
  };
  const chequer = (x, y, w, h, n, rows = 2) => {
    const a = w / n, b = h / rows;
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) { g.fillStyle = (i + j) & 1 ? '#17181b' : '#f4f2ec'; g.fillRect(x + i * a, y + j * b, a + 0.5, b + 0.5); }
  };
  // Salt and sun: faint runs down from the upper edge.
  const weather = (w, h, much) => {
    for (let i = 0; i < 60 * much; i++) {
      const x = random() * w, l = h * random.range(0.2, 0.9);
      const run = g.createLinearGradient(0, 0, 0, l);
      run.addColorStop(0, `rgba(96,84,66,${0.1 * random()})`); run.addColorStop(1, 'rgba(96,84,66,0)');
      g.fillStyle = run; g.fillRect(x, 0, random.range(2, 12), l);
    }
  };

  // The board: 9.6 x 1.2 m.
  cell('board', 0, 0, 2048, 256, (w, h) => {
    g.fillStyle = PAPER; g.fillRect(0, 0, w, h);
    chequer(0, 0, 192, h, 6, 8); chequer(w - 192, 0, 192, h, 6, 8);
    scales(g, 192, 0, 330, h, 34, '#7fa9cf', INK);
    g.fillStyle = RED; g.beginPath(); g.moveTo(522, 0); g.lineTo(572, 0); g.lineTo(512, h); g.lineTo(462, h); g.fill();
    g.beginPath(); g.moveTo(w - 192, 0); g.lineTo(w - 222, 0); g.lineTo(w - 262, h); g.lineTo(w - 192, h); g.fill();
    text(g, '潮凪', 214, 40, 252, 176, { font: BRUSH, fill: '#ffffff', stroke: INK, line: 16 });
    text(g, 'HARBOR DRIVE', 590, 42, 1180, 124, { font: LATIN, fill: INK, lean: 0.2, wide: 2 });
    g.fillStyle = RED; g.fillRect(596, 186, 1130, 5);
    text(g, '潮凪みなと周回路　一周四・六キロ　START / FINISH', 600, 202, 1120, 32, { fill: INK, wide: 1.4 });
    weather(w, h, 0.7);
  }, 1);
  // Big-catch flags, hung from the beam.
  FLAGS.forEach(([word, ground, ink, sea], i) => cell(`flag${i}`, i * 260, 264, 256, 160, (w, h) => {
    g.fillStyle = ground; g.fillRect(0, 0, w, h);
    swell(g, -10, h * 0.6, w + 20, h * 0.45, sea, '#f6f2e8');
    if (word.length === 2) text(g, word, 26, 18, w - 52, h * 0.58, { font: BRUSH, fill: ink, stroke: ground === PAPER ? '#ffffff' : INK, line: 9 });
    else { text(g, word, 16, 16, 108, h * 0.62, { font: BRUSH, fill: ink, stroke: ink === PAPER ? INK : '#ffffff', line: 7 }); bream(g, 186, 62, 50); }
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(0, 0, w, 6);
  }));
  // Upright banners on the legs, 0.72 x 3.7 m.
  const banner = (name, x, word, ground, ink, mark) => cell(name, x, 264, 144, 740, (w, h) => {
    g.fillStyle = ground; g.fillRect(0, 0, w, h);
    scales(g, 0, h - 170, w, 170, 24, mark, ground);
    g.fillStyle = ink; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 180, w, 5);
    upright(g, word, 20, 26, w - 40, h - 226, { font: BRUSH, fill: ink });
    weather(w, h, 0.25);
  });
  banner('bannerL', 1576, '潮凪みなと祭', INK, '#f6f1e4', '#6f9dc8');
  banner('bannerR', 1728, '大漁祈願', '#b92c1c', '#f6f1e4', '#e6a08f');
  // Lamp glass: rows of diodes behind a clear cover.
  cell('lens', 1884, 264, 144, 144, (w) => {
    g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, w, w);
    const step = 12, r = 4.6;
    for (let j = -6; j <= 6; j++) for (let i = -7; i <= 7; i++) {
      const x = w / 2 + (i + (j & 1 ? 0.5 : 0)) * step, y = w / 2 + j * step * 0.87;
      const dot = g.createRadialGradient(x, y, 0, x, y, r);
      dot.addColorStop(0, '#ffffff'); dot.addColorStop(0.55, '#f2f2f2'); dot.addColorStop(1, 'rgba(130,130,130,0)');
      g.fillStyle = dot; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  cell('concrete', 0, 432, 256, 256, (w, h) => {
    g.fillStyle = '#b4b0a6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = random.int(120, 205); g.fillStyle = `rgba(${v},${v - 3},${v - 10},0.35)`; g.fillRect(random() * w, random() * h, random.range(1, 9), random.range(1, 7)); }
    weather(w, h, 1.4);
  });
  cell('hazard', 264, 432, 256, 64, (w, h) => {
    g.fillStyle = '#e8b21c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#17181a';
    for (let x = -64; x < w; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 96, 0); g.lineTo(x + 64, 0); g.fill(); }
  });
  cell('lattice', 264, 680, 256, 64, (w, h) => {
    g.fillStyle = '#4e5d6b'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.beginPath();
    for (let x = 0; x < w; x += 128) { g.moveTo(x, 4); g.lineTo(x + 64, h - 4); g.lineTo(x + 128, 4); }
    g.stroke(); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 9); g.fillRect(0, h - 9, w, 9);
  });
  cell('plain', 264, 504, 64, 64, (w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); }, 24);
  cell('plate', 336, 504, 256, 160, (w, h) => {
    g.fillStyle = '#e9e6da'; g.fillRect(0, 0, w, h);
    g.strokeStyle = INK; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
    text(g, '計時・信号制御盤', 22, 24, w - 44, 34, {});
    text(g, 'さわらないでください', 22, 76, w - 44, 26, { fill: RED });
    text(g, '潮凪みなと祭実行委員会', 22, 120, w - 44, 18, {});
  });

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  map.name = 'start-prints';
  return { map, cells };
}
