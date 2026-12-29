// Generated textures for the road and the hard surfaces beside it.
import * as THREE from 'three';
import { rng } from '../core/math.js';
import { fbmField, packLayer } from './roadPixels.js';
import { ASPHALT_SIZE, GROUND_LAYERS, GROUND_SIZE, HARD, HARD_LAYERS, HARD_SIZE, RECIPES } from './roadLayers.js';

const KANJI = '"Yu Gothic UI", "Yu Gothic", "Meiryo", "Noto Sans JP", "MS PGothic", sans-serif';

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

function finish(texture, anisotropy, colour) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  if (texture.image.data) texture.needsUpdate = true; // else still being painted
  return texture;
}

// Four independent smooth noises in one small texture, for breaking repetition.
export function macroTexture() {
  const n = 256, data = new Uint8Array(n * n * 4);
  const f = [fbmField(n, 4, 5, 11, 0.55), fbmField(n, 6, 5, 23, 0.6), fbmField(n, 9, 4, 37, 0.6), fbmField(n, 24, 3, 51, 0.6)];
  for (const field of f) {
    let lo = 1, hi = 0;
    for (const v of field) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < field.length; i++) field[i] = (field[i] - lo) / (hi - lo);
  }
  for (let i = 0; i < n * n; i++) for (let k = 0; k < 4; k++) data[i * 4 + k] = f[k][i] * 255;
  return finish(new THREE.DataTexture(data, n, n, THREE.RGBAFormat), 1, false);
}

// 12.8 m across by 51.2 m along, holding the history of the surface:
// R cracks, G bitumen seals, B repair patches (0.5 = original), A stains.
export function wearTexture(anisotropy) {
  const W = 1024, H = 2048, S = 80, R = H / 51.2; // pixels per metre across and along
  const random = rng(77);
  const lines = canvas(W, H), patches = canvas(W, H);
  const a = lines.getContext('2d', { willReadFrequently: true });
  const b = patches.getContext('2d', { willReadFrequently: true });
  a.fillStyle = '#000';
  a.fillRect(0, 0, W, H);
  a.globalCompositeOperation = 'lighter';
  a.lineJoin = a.lineCap = 'round';
  b.fillStyle = 'rgb(128,128,128)';
  b.fillRect(0, 0, W, H);

  const walk = (x, y, angle, length, sway) => {
    const pts = [[x, y]];
    for (let d = 0; d < length; d += 0.12) {
      angle += (random() - 0.5) * sway;
      x += Math.cos(angle) * 0.12;
      y += Math.sin(angle) * 0.12;
      pts.push([x, y]);
    }
    return pts;
  };
  const stroke = (pts, width, style) => {
    a.strokeStyle = style;
    for (const wrapY of [-51.2, 0, 51.2]) {
      a.save();
      a.scale(S, R);
      a.lineWidth = width;
      a.beginPath();
      pts.forEach(([x, y], i) => (i ? a.lineTo(x, y + wrapY) : a.moveTo(x, y + wrapY)));
      a.stroke();
      a.restore();
    }
  };
  // Long cracks near the wheel paths, some of them sealed with bitumen.
  for (let i = 0; i < 26; i++) {
    const x = random.pick([2.1, 3.5, 5.0, 6.4, 7.8, 9.3, 10.7]) + random.range(-0.4, 0.4);
    const pts = walk(x, random() * 51.2, Math.PI / 2, random.range(2, 9), 0.5).map(([px, py]) => [x + (px - x) * 0.35, py]);
    if (random.chance(0.35)) stroke(pts, random.range(0.035, 0.06), 'rgb(0,215,0)');
    else stroke(pts, 0.018, 'rgb(190,0,0)');
  }
  // Transverse thermal cracks.
  for (let i = 0; i < 20; i++) {
    const pts = walk(random.range(0.5, 9), random() * 51.2, random.range(-0.15, 0.15), random.range(1.5, 6.5), 0.6);
    const sealed = random.chance(0.4);
    stroke(pts, sealed ? random.range(0.035, 0.055) : 0.016, sealed ? 'rgb(0,200,0)' : 'rgb(170,0,0)');
  }
  // A few crazed areas.
  for (let i = 0; i < 6; i++) {
    const cx = random.pick([3, 5, 7.8, 9.8]), cy = random() * 51.2;
    for (let k = 0; k < 26; k++) {
      stroke(walk(cx + random.range(-0.55, 0.55), cy + random.range(-1.3, 1.3), random() * 6.3, random.range(0.2, 0.7), 0.9), 0.012, 'rgb(135,0,0)');
    }
  }
  // Repairs: small squares, long service trenches and cuts across the lane.
  const patch = (x, y, w, h, tone) => {
    for (const wrapY of [-51.2, 0, 51.2]) {
      b.fillStyle = `rgb(${tone},${tone},${tone})`;
      b.fillRect(x * S, (y + wrapY) * R, w * S, h * R);
    }
    stroke([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 0.035, `rgb(0,${random.int(40, 130)},0)`);
  };
  for (let i = 0; i < 6; i++) patch(random.range(0.6, 10), random() * 51.2, random.range(0.7, 2.2), random.range(0.9, 4), random.pick([62, 84, 96, 158, 172]));
  patch(3.2, 6, 0.75, 17, 78);
  patch(9.0, 27, 0.9, 13, 92);
  patch(1.2, 33.5, 5.2, 1.1, 70);
  patch(6.6, 47, 5.0, 0.9, 100);

  const la = a.getImageData(0, 0, W, H).data, lb = b.getImageData(0, 0, W, H).data;
  const stainA = fbmField(512, 6, 6, 301, 0.58), data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = (y >> 2) * 512;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      data[o] = la[o]; data[o + 1] = la[o + 1]; data[o + 2] = lb[o];
      data[o + 3] = stainA[sy + (x >> 1)] * 255;
    }
  }
  return finish(new THREE.DataTexture(data, W, H, THREE.RGBAFormat), anisotropy, false);
}

// Paint and ironwork laid on the road: one atlas, rects in [u0, v0, u1, v1].
export function drawMarks(pixels) {
  const N = 2048, c = canvas(pixels, pixels), g = c.getContext('2d', { willReadFrequently: true });
  g.scale(pixels / N, pixels / N);
  const rects = {};
  const place = (name, x, y, w, h) => { rects[name] = [x / N, 1 - (y + h) / N, (x + w) / N, 1 - y / N]; };
  const white = 'rgb(230,230,222)', orange = 'rgb(226,150,34)';
  // Transparent areas keep paint colour so the mip chain does not darken edges.
  const text = (name, lines, x, y, w, h, colour, squash = 1) => {
    g.save();
    g.fillStyle = colour;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const row = h / lines.length;
    lines.forEach((line, i) => {
      g.save();
      g.translate(x + w / 2, y + row * (i + 0.5));
      const size = 400;
      g.font = `900 ${size}px ${KANJI}`;
      const m = g.measureText(line), tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      g.scale(((w * 0.94) / m.width) * squash, (row * 0.88) / tall);
      g.lineWidth = 16;
      g.strokeStyle = colour;
      const dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      g.strokeText(line, 0, dy);
      g.fillText(line, 0, dy);
      g.restore();
    });
    g.restore();
    place(name, x, y, w, h);
  };
  text('stop', ['止', 'ま', 'れ'], 0, 0, 400, 1500, white);
  text('slow', ['徐', '行'], 410, 0, 400, 1000, white);
  text('forty', ['40'], 820, 0, 480, 800, orange);
  text('fifty', ['50'], 1310, 0, 480, 800, orange);
  text('start', ['START'], 820, 810, 1000, 300, white);
  text('curve', ['急', 'カ', '｜', 'ブ'], 410, 1010, 260, 1030, white);
  g.fillStyle = white;
  g.fillRect(700, 1130, 100, 100);
  place('white', 720, 1150, 60, 60);
  // Diamond that warns of a crossing ahead.
  g.strokeStyle = white;
  g.lineWidth = 34;
  g.lineJoin = 'miter';
  g.beginPath();
  g.moveTo(1500, 1290); g.lineTo(1610, 1530); g.lineTo(1500, 1770); g.lineTo(1390, 1530);
  g.closePath();
  g.stroke();
  place('diamond', 1360, 1240, 280, 580);
  // Chequered line: two rows of half-metre squares, two metres per repeat.
  for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = (x + y) & 1 ? 'rgb(34,34,36)' : white;
    g.fillRect(820 + x * 64, 1130 + y * 64, 64, 64);
  }
  place('chequer', 822, 1132, 252, 124);
  // Expansion joint: steel comb with rubber between.
  g.fillStyle = 'rgb(44,44,46)';
  g.fillRect(1100, 1130, 512, 128);
  g.fillStyle = 'rgb(118,116,112)';
  g.fillRect(1100, 1130, 512, 26);
  g.fillRect(1100, 1232, 512, 26);
  for (let x = 0; x < 16; x++) {
    g.fillRect(1100 + x * 32, 1150, 15, 62);
    g.fillRect(1116 + x * 32, 1178, 15, 62);
  }
  place('joint', 1102, 1130, 508, 128);
  // Manhole covers: a plain treaded one and the town's fish-and-wave design.
  const cover = (name, x, y, fancy) => {
    const r = 124;
    g.save();
    g.translate(x + 128, y + 128);
    g.fillStyle = 'rgb(58,57,56)';
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
    g.strokeStyle = 'rgb(92,90,87)';
    g.lineWidth = 9;
    g.beginPath(); g.arc(0, 0, r - 8, 0, 7); g.stroke();
    g.beginPath(); g.arc(0, 0, r - 26, 0, 7); g.clip();
    if (fancy) {
      g.fillStyle = 'rgb(52,104,140)';
      g.fillRect(-r, -r, 2 * r, 2 * r);
      g.strokeStyle = 'rgb(202,206,200)';
      g.lineWidth = 6;
      for (let q = -3; q < 5; q++) for (let k = -4; k < 5; k++) for (const e of [26, 16, 6]) {
        g.beginPath(); g.arc(k * 54 + (q & 1) * 27, q * 24 + 60, e, Math.PI, 0); g.stroke();
      }
      g.fillStyle = 'rgb(206,160,62)';
      g.beginPath(); g.ellipse(-8, -22, 52, 25, -0.15, 0, 7); g.fill();
      g.beginPath(); g.moveTo(36, -30); g.lineTo(78, -58); g.lineTo(72, -6); g.fill();
      g.fillStyle = 'rgb(48,46,44)';
      g.beginPath(); g.arc(-36, -28, 5, 0, 7); g.fill();
    } else {
      g.fillStyle = 'rgb(98,96,92)';
      for (let q = -6; q < 7; q++) for (let k = -6; k < 7; k++) {
        g.save(); g.translate(k * 19, q * 19); g.rotate((k + q) & 1 ? 0.78 : -0.78); g.fillRect(-7, -2.5, 14, 5); g.restore();
      }
    }
    g.restore();
    place(name, x, y, 256, 256);
  };
  cover('cover', 820, 1280, false);
  cover('fish', 1090, 1280, true);
  return { canvas: c, rects };
}

export function markingAtlas(anisotropy) {
  const N = 2048, { canvas: c, rects } = drawMarks(N), g = c.getContext('2d');
  const image = g.getImageData(0, 0, N, N), d = image.data, data = new Uint8Array(d.length);
  for (let y = 0; y < N; y++) data.set(d.subarray((N - 1 - y) * N * 4, (N - y) * N * 4), y * N * 4);
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 0) { data[i] = 200; data[i + 1] = 190; data[i + 2] = 160; }
  const texture = finish(new THREE.DataTexture(data, N, N, THREE.RGBAFormat), anisotropy, true);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return { texture, rects };
}

// Signs drawn into one square layer; rects in the same convention as the atlas.
export const SIGN = {
  chevronL: [0, 0.5, 0.25, 0.75], chevronR: [0.25, 0.5, 0.5, 0.75], exit: [0, 0.25, 0.25, 0.375],
  hydrant: [0.25, 0.25, 0.375, 0.375], plate: [0, 0.75, 1, 1], reflector: [0.5, 0.5, 0.625, 0.625],
  lamp: [0.75, 0.5, 0.875, 0.625], bridge: [0.375, 0.25, 1, 0.45], stripe: [0, 0, 0.5, 0.25],
  bay: [0.5, 0, 1, 0.17], height: [0.5, 0.63, 0.75, 0.75], port: [0.75, 0.63, 1, 0.75],
  high: [0.625, 0.5, 0.75, 0.625], lights: [0, 0.38, 0.375, 0.495], km24: [0.875, 0.5, 0.9375, 0.625], km34: [0.9375, 0.5, 1, 0.625],
};

export function drawSigns(n) {
  const c = canvas(n, n), g = c.getContext('2d', { willReadFrequently: true });
  const box = ([u0, v0, u1, v1]) => [u0 * n, (1 - v1) * n, (u1 - u0) * n, (v1 - v0) * n];
  g.fillStyle = '#8a8a86';
  g.fillRect(0, 0, n, n);
  for (const [name, dir] of [['chevronL', -1], ['chevronR', 1]]) {
    const [x, y, w, h] = box(SIGN[name]);
    g.fillStyle = '#f0bd12';
    g.fillRect(x, y, w, h);
    g.save();
    g.translate(x + w / 2, y + h / 2);
    g.scale(dir, 1);
    g.fillStyle = '#17171a';
    g.beginPath();
    for (const [px, py] of [[-0.3, -0.5], [0.02, -0.5], [0.36, 0], [0.02, 0.5], [-0.3, 0.5], [0.04, 0]]) g.lineTo(px * w, py * h);
    g.fill();
    g.restore();
  }
  { // Tunnel name plate
    const [x, y, w, h] = box(SIGN.plate);
    g.fillStyle = '#2c2e2f';
    g.fillRect(x, y, w, h);
    g.strokeStyle = '#b9a467';
    g.lineWidth = n / 170;
    g.strokeRect(x + n / 80, y + n / 80, w - n / 40, h - n / 40);
    g.fillStyle = '#d9c58a';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${n * 0.135}px "Yu Mincho", "MS PMincho", serif`;
    g.fillText('潮鳴トンネル', x + w / 2, y + h * 0.42, w * 0.9);
    g.font = `600 ${n * 0.034}px ${KANJI}`;
    g.fillText('延長 300 m　平成七年三月竣工', x + w / 2, y + h * 0.83);
  }
  { // Bridge name plate
    const [x, y, w, h] = box(SIGN.bridge);
    g.fillStyle = '#3a3d3c';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#dcd6c2';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${h * 0.62}px "Yu Mincho", "MS PMincho", serif`;
    g.fillText('潮見大橋', x + w / 2, y + h * 0.54, w * 0.9);
  }
  { // Emergency exit
    const [x, y, w, h] = box(SIGN.exit);
    g.fillStyle = '#0f9a55';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#f2fff6';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.6}px ${KANJI}`;
    g.fillText('非常口', x + w / 2, y + h * 0.54, w * 0.9);
  }
  { // Hydrant box
    const [x, y, w, h] = box(SIGN.hydrant);
    g.fillStyle = '#b52a22';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#f4ece2';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.4}px ${KANJI}`;
    g.fillText('消火', x + w / 2, y + h * 0.52, w * 0.86);
  }
  // Blue road signs: the bay below the bridge, how high one is above the sea, how far to go.
  for (const [name, ground, rows] of [
    ['bay', '#1c4f97', [['潮見湾', 0.36, 0.5], ['Shiomi Bay', 0.79, 0.24]]],
    ['height', '#1f5fae', [['海抜', 0.27, 0.32], ['57 m', 0.66, 0.5]]],
    ['port', '#1c4f97', [['潮見港', 0.3, 0.4], ['2.2 km', 0.73, 0.34]]],
  ]) {
    const [x, y, w, h] = box(SIGN[name]);
    g.fillStyle = ground;
    g.fillRect(x, y, w, h);
    g.strokeStyle = g.fillStyle = '#eef2f2';
    g.lineWidth = h * 0.035;
    g.strokeRect(x + h * 0.06, y + h * 0.06, w - h * 0.12, h - h * 0.12);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [text, at, size] of rows) { g.font = `700 ${h * size}px ${KANJI}`; g.fillText(text, x + w / 2, y + h * at, w * 0.84); }
  }
  { // No load higher than this: a red ring, and the figure between two arrow heads
    const [x, y, w, h] = box(SIGN.high), cx = x + w / 2, cy = y + h / 2;
    g.fillStyle = '#f1f2ee';
    g.fillRect(x, y, w, h);
    g.strokeStyle = '#c3222b';
    g.lineWidth = w * 0.105;
    g.beginPath(); g.arc(cx, cy, w * 0.435, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#1b3f8f';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.32}px ${KANJI}`;
    g.fillText('3.8m', cx, cy + h * 0.02, w * 0.66);
    for (const f of [-1, 1]) { g.beginPath(); g.moveTo(cx - w * 0.11, cy + f * h * 0.31); g.lineTo(cx + w * 0.11, cy + f * h * 0.31); g.lineTo(cx, cy + f * h * 0.20); g.fill(); }
  }
  { // Lights on in the tunnel
    const [x, y, w, h] = box(SIGN.lights);
    g.fillStyle = '#f1f2ee';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#1c4f97';
    g.fillRect(x + h * 0.06, y + h * 0.06, w - h * 0.12, h - h * 0.12);
    g.fillStyle = '#f4f6f6';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${h * 0.5}px ${KANJI}`;
    g.fillText('ライト点灯', x + w / 2, y + h * 0.53, w * 0.86);
  }
  for (const [name, text] of [['km24', '2.4'], ['km34', '3.4']]) { // Kilometre posts: prefecture blue
    const [x, y, w, h] = box(SIGN[name]);
    g.fillStyle = '#1c4f97';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#f4f6f6';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${h * 0.2}px ${KANJI}`;
    g.fillText('潮見', x + w / 2, y + h * 0.2, w * 0.8);
    g.font = `800 ${h * 0.34}px ${KANJI}`;
    g.fillText(text, x + w / 2, y + h * 0.5, w * 0.84);
    g.font = `700 ${h * 0.17}px ${KANJI}`;
    g.fillText('km', x + w / 2, y + h * 0.8, w * 0.8);
  }
  const plain = (name, colour) => { const b = box(SIGN[name]); g.fillStyle = colour; g.fillRect(...b); };
  plain('reflector', '#ff7a1c');
  plain('lamp', '#fff4dc');
  {
    const [x, y, w, h] = box(SIGN.stripe);
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = '#e8b80e';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#1b1b1d';
    for (let k = -4; k < 9; k++) {
      g.beginPath();
      g.moveTo(x + (k * w) / 4, y + h); g.lineTo(x + ((k + 0.5) * w) / 4, y + h);
      g.lineTo(x + ((k + 0.5) * w) / 4 + h, y); g.lineTo(x + (k * w) / 4 + h, y);
      g.fill();
    }
    g.restore();
  }
  return g.getImageData(0, 0, n, n).data;
}

// Runs a recipe in a worker of its own while the main thread builds the world, and
// fills the two textures when it is done. `touch` may add to the pixels first.
// Paints here and now where workers are missing or fail. Returns the textures and
// two promises: `begun`, since a worker cannot load while the main thread is busy,
// and `done`.
function paint(name, [colour, detail], touch) {
  const deliver = (pixels) => {
    touch?.(pixels);
    colour.image.data = pixels.colour;
    detail.image.data = pixels.detail;
    colour.needsUpdate = detail.needsUpdate = true;
  };
  const job = {};
  if (typeof Worker === 'undefined') deliver(RECIPES[name]());
  else {
    job.begun = new Promise((begin) => {
      job.done = new Promise((finish) => {
        const worker = new Worker(new URL('./roadPainter.js', import.meta.url), { type: 'module' });
        const end = (pixels) => { worker.terminate(); deliver(pixels); begin(); finish(); };
        worker.onmessage = ({ data }) => {
          if (data !== 'begun') { end(data); return; }
          worker.postMessage(name);
          begin();
        };
        worker.onerror = () => end(RECIPES[name]());
      });
    });
  }
  return [colour, detail, job];
}

const flat = (n, anisotropy, srgb) => finish(new THREE.DataTexture(null, n, n, THREE.RGBAFormat), anisotropy, srgb);
const stack = (n, layers, anisotropy, srgb) => finish(new THREE.DataArrayTexture(null, n, n, layers), anisotropy, srgb);

export const asphaltTextures = (anisotropy) => paint('asphalt',
  [flat(ASPHALT_SIZE, anisotropy, true), flat(ASPHALT_SIZE, anisotropy, false)]);

export const groundTextures = (anisotropy) => paint('ground',
  [stack(GROUND_SIZE, GROUND_LAYERS, anisotropy, true), stack(GROUND_SIZE, GROUND_LAYERS, anisotropy, false)]);

export function hardscapeTextures(anisotropy) {
  const n = HARD_SIZE, image = drawSigns(n);
  const pair = [stack(n, HARD_LAYERS, anisotropy, true), stack(n, HARD_LAYERS, anisotropy, false)];
  return paint('hardscape', pair, ({ colour, detail }) => {
    packLayer(n, colour, detail, HARD.signs, 0, (i, out) => {
      const x = i % n, y = n - 1 - ((i / n) | 0), o = (y * n + x) * 4;
      out[0] = image[o]; out[1] = image[o + 1]; out[2] = image[o + 2];
      out[3] = 0.5;
      out[4] = 0.4;
    });
  });
}
