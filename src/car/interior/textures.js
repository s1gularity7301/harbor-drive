import * as THREE from 'three';
import { rng } from '../../core/math.js';
import { t } from '../../core/lang.js';

// Tiling surface detail, all generated. `size` is the side of one tile in metres;
// geometry UVs are in metres, so repeat = 1 / size keeps the true scale.

function texture(canvas, size, { srgb = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / size, 1 / size);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function canvasOf(n, m = n) {
  const c = document.createElement('canvas');
  c.width = n; c.height = m;
  return c;
}

// Height field (tileable Float32Array) to a tangent-space normal map.
function normalCanvas(h, n, strength) {
  const c = canvasOf(n), g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data;
  for (let y = 0; y < n; y++) {
    const yu = ((y + n - 1) % n) * n, yd = ((y + 1) % n) * n;
    for (let x = 0; x < n; x++) {
      const l = h[y * n + ((x + n - 1) % n)], r = h[y * n + ((x + 1) % n)];
      const dx = (l - r) * strength, dy = (h[yd + x] - h[yu + x]) * strength;
      const k = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), i = (y * n + x) * 4;
      d[i] = 127.5 + dx * k; d[i + 1] = 127.5 + dy * k; d[i + 2] = 127.5 + k; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function greyCanvas(h, n, lo, hi) {
  const c = canvasOf(n), g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data;
  for (let i = 0; i < n * n; i++) {
    const v = lo + (hi - lo) * Math.max(0, Math.min(1, h[i]));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Tileable cellular height: rounded pebbles separated by creases.
function pebbles(n, cells, seed) {
  const r = rng(seed), px = new Float32Array(cells * cells * 3), h = new Float32Array(n * n);
  for (let i = 0; i < cells * cells; i++) { px[i * 3] = r(); px[i * 3 + 1] = r(); px[i * 3 + 2] = r(); }
  const s = cells / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x * s, v = y * s, cu = Math.floor(u), cv = Math.floor(v);
    let a = 9, b = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const q = (((cv + j + cells) % cells) * cells + ((cu + i + cells) % cells)) * 3;
      const dx = cu + i + 0.15 + px[q] * 0.7 - u, dy = cv + j + 0.15 + px[q + 1] * 0.7 - v, d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; id = q; } else if (d < b) b = d;
    }
    const e = Math.sqrt(b) - Math.sqrt(a), t = Math.min(1, e / 0.42);
    h[y * n + x] = t * (2 - t) * (0.8 + 0.2 * px[id + 2]);
  }
  return h;
}

function fibres(n, count, seed, len, spread) {
  const c = canvasOf(n), g = c.getContext('2d', { willReadFrequently: true }), r = rng(seed);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, n, n);
  g.lineWidth = 1.2;
  for (let i = 0; i < count; i++) {
    const x = r() * n, y = r() * n, a = -Math.PI / 2 + (r() - 0.5) * spread, l = len * (0.5 + r());
    const v = Math.floor(60 + r() * 150);
    g.strokeStyle = `rgba(${v},${v},${v},.5)`;
    for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {
      if (x + ox < -l || x + ox > n + l || y + oy < -l || y + oy > n + l) continue;
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
      g.stroke();
    }
  }
  const d = g.getImageData(0, 0, n, n).data, h = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) h[i] = d[i * 4] / 255;
  return h;
}

// What a surface looks like from arm's length, where the fine grain is smaller than a
// pixel: soft wrinkles (rg, a tangent normal), tone (b) and polish (a). One tile covers
// WEAR metres and serves every soft material.
export const WEAR = 0.3;
export function wearMap(aniso, n = 320) {
  const r = rng(41), h = new Float32Array(n * n), tone = new Float32Array(n * n), out = new Uint8Array(n * n * 4);
  // Tiling value noise; `long` stretches it along the tile
  const layer = (to, cells, amp, long = 1, ridge = false) => {
    const w = cells, v = Math.max(2, Math.round(cells / long)), g = Array.from({ length: w * v }, () => r());
    for (let y = 0; y < n; y++) {
      const b = (y / n) * v, j = Math.floor(b), fb = b - j, sb = fb * fb * (3 - 2 * fb), j1 = ((j + 1) % v) * w;
      for (let x = 0; x < n; x++) {
        const a = (x / n) * w, i = Math.floor(a), fa = a - i, sa = fa * fa * (3 - 2 * fa), i1 = (i + 1) % w;
        const p = g[j * w + i] + (g[j * w + i1] - g[j * w + i]) * sa, q = g[j1 + i] + (g[j1 + i1] - g[j1 + i]) * sa, k = p + (q - p) * sb;
        to[y * n + x] += amp * (ridge ? 1 - Math.abs(2 * k - 1) ** 0.7 : k);
      }
    }
  };
  layer(h, 5, 5); layer(h, 11, 2); layer(h, 26, -0.55, 2.6, true); layer(h, 37, -0.35, 0.5, true);
  const cells = pebbles(n, 52, 17);
  for (let i = 0; i < n * n; i++) h[i] += cells[i] * 0.42;
  layer(tone, 4, 0.5); layer(tone, 9, 0.3); layer(tone, 30, 0.2, 2);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = h[y * n + ((x + n - 1) % n)] - h[y * n + ((x + 1) % n)], dy = h[((y + n - 1) % n) * n + x] - h[((y + 1) % n) * n + x];
    out[i * 4] = byte(0.5 + dx * 0.9); out[i * 4 + 1] = byte(0.5 + dy * 0.9);
    out[i * 4 + 2] = byte(0.5 + (tone[i] - 0.5) * 1.8); out[i * 4 + 3] = byte(0.35 + 0.65 * cells[i] * (0.55 + 0.9 * (1 - tone[i])));
  }
  const t = new THREE.DataTexture(out, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

export function createTextures(aniso = 8) {
  const opt = { aniso };

  // Nappa leather: about 1.7 mm pebbles.
  const grain = pebbles(288, 25, 11);
  const leatherNormal = texture(normalCanvas(grain, 288, 1.5), 0.043, opt);
  const leatherRough = texture(greyCanvas(grain, 288, 255, 205), 0.043, opt);

  // Perforated leather: 1.1 mm holes on a 4.4 mm staggered grid.
  const n = 256, holes = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const p = n / 4, row = Math.floor((y / p) * 2), cx = ((x / p + (row % 2) * 0.5) % 1) - 0.5, cy = (((y / p) * 2) % 1) - 0.5;
    const d = Math.hypot(cx, cy * 0.5) * 4.4;
    holes[y * n + x] = Math.max(0, Math.min(1, (d - 0.45) / 0.35));
  }
  const perfNormal = texture(normalCanvas(holes, n, 2.2), 0.0176, opt);
  const perfColor = texture(greyCanvas(holes, n, 18, 255), 0.0176, { ...opt, srgb: true });

  // Suede: short combed nap, stronger in colour than in relief.
  const nap = fibres(256, 5200, 5, 9, 1.5);
  const suedeNormal = texture(normalCanvas(nap, 256, 1.1), 0.045, opt);
  const suedeColor = texture(greyCanvas(nap, 256, 150, 255), 0.045, { ...opt, srgb: true });

  // Race suit: a fine twill, ribs of 1.5 mm that climb to the right.
  const wn = 128, rib = new Float32Array(wn * wn), thread = rng(29), odd = Array.from({ length: 16 }, () => 0.8 + 0.2 * thread());
  for (let y = 0; y < wn; y++) for (let x = 0; x < wn; x++) {
    const k = ((x + y) / 16) % 1, across = ((x - y + wn) / 8) % 1;
    rib[y * wn + x] = Math.sin(Math.PI * k) ** 0.7 * (0.72 + 0.28 * Math.sin(Math.PI * across)) * odd[Math.floor((x + y) / 16) % 8];
  }
  const twillNormal = texture(normalCanvas(rib, wn, 2.4), 0.012, opt);
  const twillColor = texture(greyCanvas(rib, wn, 120, 255), 0.012, { ...opt, srgb: true });

  const pile = pebbles(192, 30, 23);
  const carpetNormal = texture(normalCanvas(pile, 192, 3.4), 0.056, opt);
  const carpetColor = texture(greyCanvas(pile, 192, 95, 255), 0.056, { ...opt, srgb: true });

  // 2x2 twill, 2.6 mm tows. Warp and weft get opposite slopes, so they flash
  // alternately as the view moves.
  const cn = 256, tow = cn / 4, twill = canvasOf(cn), tn = canvasOf(cn);
  {
    const g = twill.getContext('2d'), a = g.createImageData(cn, cn), b = g.createImageData(cn, cn), r = rng(3);
    const streak = Array.from({ length: cn }, () => r());
    for (let y = 0; y < cn; y++) for (let x = 0; x < cn; x++) {
      const i = Math.floor(x / tow), j = Math.floor(y / tow), warp = (i + j) % 4 < 2;
      const u = (x % tow) / tow - 0.5, v = (y % tow) / tow - 0.5;
      const across = warp ? u : v, fibre = streak[warp ? x : y];
      const round = 1 - (across * 2) ** 4;
      const k = (y * cn + x) * 4, base = (warp ? 46 : 25) + fibre * 13;
      a.data[k] = a.data[k + 1] = base * (0.45 + 0.55 * round); a.data[k + 2] = a.data[k] * 1.05; a.data[k + 3] = 255;
      const s = across * 0.9 + (fibre - 0.5) * 0.22, bend = warp ? 0.16 : -0.16;
      const nx = warp ? s : bend, ny = warp ? bend : s, l = Math.hypot(nx, ny, 1);
      b.data[k] = 127.5 + (nx / l) * 127.5; b.data[k + 1] = 127.5 + (ny / l) * 127.5; b.data[k + 2] = 127.5 + 127.5 / l; b.data[k + 3] = 255;
    }
    g.putImageData(a, 0, 0);
    tn.getContext('2d').putImageData(b, 0, 0);
  }
  const carbonColor = texture(twill, 0.0104, { ...opt, srgb: true });
  const carbonNormal = texture(tn, 0.0104, opt);

  const brush = fibres(256, 2600, 9, 120, 0.02);
  const brushedRough = texture(greyCanvas(brush, 256, 110, 255), 0.05, opt);

  const wear = wearMap(aniso);
  const list = { wear, leatherNormal, leatherRough, perfNormal, perfColor, suedeNormal, suedeColor, twillNormal, twillColor, carpetNormal, carpetColor, carbonColor, carbonNormal, brushedRough };
  return { ...list, dispose() { Object.values(list).forEach((t) => t.dispose()); } };
}

// Printed legends share one atlas. Cells are 128 px squares, 8 per row; `wide`
// legends take two cells.
const LEGENDS = [
  'left', 'right', 'wiper', 'wash', 'beam', 'horn', 'radio', 'voice',
  'plus', 'minus', 'hazard', 'lift', 'window', 'lock', 'fan', 'damper',
  'esc', 'exhaust', 'defrost', 'home', 'mirror', 'light', 'dot', 'phone',
];
const WIDE = [t('街機', 'ARCADE'), t('運動', 'SPORT'), t('擬真', 'SIM'), t('啟動', 'START'), 'KAZE', 'GT-H', 'R', 'N', 'D', 'M', 'ECO', t('彈射', 'LAUNCH')];
const CELL = 128, COLS = 8;

export function createLegends(scale = 1) {
  const c = canvasOf(CELL * COLS * scale, CELL * 8 * scale), g = c.getContext('2d');
  g.scale(scale, scale);
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineCap = g.lineJoin = 'round';
  const line = (...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const arc = (x, y, r, a = 0, b = Math.PI * 2) => { g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  const wave = (y, x0 = -34, x1 = 34, h = 6) => {
    g.beginPath();
    for (let x = x0; x <= x1; x += 2) g[x === x0 ? 'moveTo' : 'lineTo'](x, y + Math.sin(((x - x0) / (x1 - x0)) * Math.PI * 4) * h);
    g.stroke();
  };
  const arrow = (s) => { g.beginPath(); [[-40, 0], [0, -32], [0, -14], [38, -14], [38, 14], [0, 14], [0, 32]].forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * s, y)); g.closePath(); g.fill(); };
  const draw = {
    left: () => arrow(1), right: () => arrow(-1),
    wiper: () => { arc(0, 34, 62, -Math.PI * 0.82, -Math.PI * 0.18); line([-50, -4], [-28, 20], [28, 20], [50, -4]); line([0, 34], [22, -18]); },
    wash: () => { line([-34, 10], [0, 34], [34, 10]); for (const x of [-22, 0, 22]) line([x, -2], [x * 1.3, -30]); },
    beam: () => { g.beginPath(); g.arc(8, 0, 30, -Math.PI / 2, Math.PI / 2); g.closePath(); g.stroke(); for (const y of [-22, 0, 22]) line([-8, y], [-44, y + 8]); },
    horn: () => { line([-34, -10], [-10, -10], [24, -32], [24, 32], [-10, 10], [-34, 10], [-34, -10]); arc(26, 0, 18, -0.9, 0.9); },
    radio: () => { line([-34, -14], [-34, 14], [-14, 14], [6, 32], [6, -32], [-14, -14], [-34, -14]); arc(8, 0, 20, -0.8, 0.8); arc(8, 0, 34, -0.8, 0.8); },
    voice: () => { g.beginPath(); g.roundRect(-13, -40, 26, 48, 13); g.stroke(); arc(0, -4, 27, 0, Math.PI); line([0, 24], [0, 38]); },
    plus: () => { g.lineWidth = 13; line([-28, 0], [28, 0]); line([0, -28], [0, 28]); },
    minus: () => { g.lineWidth = 13; line([-28, 0], [28, 0]); },
    hazard: () => { line([0, -36], [40, 32], [-40, 32], [0, -36]); g.lineWidth = 5; line([0, -12], [20, 21], [-20, 21], [0, -12]); },
    lift: () => { line([-42, 28], [42, 28]); line([0, 14], [0, -32]); line([-16, -16], [0, -34], [16, -16]); },
    window: () => { line([-34, 34], [-34, -10], [-8, -34], [34, -34], [34, 34], [-34, 34]); line([-34, 6], [34, 6]); },
    lock: () => { g.strokeRect(-24, -4, 48, 38); arc(0, -6, 17, Math.PI, 0); },
    fan: () => { for (let k = 0; k < 4; k++) { g.save(); g.rotate((k * Math.PI) / 2); g.beginPath(); g.ellipse(10, -20, 12, 20, 0.5, 0, 7); g.stroke(); g.restore(); } },
    damper: () => { line([0, -40], [0, -22]); line([-18, -22], [18, -22]); line([-16, -12], [16, -4], [-16, 6], [16, 14]); line([-18, 24], [18, 24]); line([0, 24], [0, 40]); },
    esc: () => { g.strokeRect(-20, -34, 40, 28); wave(12, -26, -6, 6); wave(12, 6, 26, 6); line([-16, 22], [-30, 38]); line([16, 22], [30, 38]); },
    exhaust: () => { arc(-20, 10, 14); arc(20, 10, 14); wave(-22, -30, 30, 6); },
    defrost: () => { line([-40, 24], [-28, -20], [28, -20], [40, 24], [-40, 24]); for (const x of [-16, 0, 16]) line([x, 14], [x, -10]); },
    home: () => { line([-34, 0], [0, -32], [34, 0]); line([-22, -8], [-22, 30], [22, 30], [22, -8]); },
    mirror: () => { g.beginPath(); g.roundRect(-38, -18, 76, 36, 14); g.stroke(); line([0, -18], [0, -34]); },
    light: () => { arc(0, 0, 15); for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; line([Math.cos(a) * 25, Math.sin(a) * 25], [Math.cos(a) * 38, Math.sin(a) * 38]); } },
    dot: () => { g.beginPath(); g.arc(0, 0, 40, 0, 7); g.fill(); },
    phone: () => { arc(0, 34, 46, -Math.PI * 0.8, -Math.PI * 0.2); g.lineWidth = 16; line([-37, 6], [-28, 16]); line([37, 6], [28, 16]); },
  };
  LEGENDS.forEach((name, i) => {
    g.save();
    g.translate(((i % COLS) + 0.5) * CELL, (Math.floor(i / COLS) + 0.5) * CELL);
    g.lineWidth = 8;
    draw[name]();
    g.restore();
  });
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  WIDE.forEach((name, i) => {
    g.font = `600 ${/[A-Z]/.test(name) ? 88 : 84}px "Noto Sans TC","Microsoft JhengHei",sans-serif`;
    g.fillText(name, ((i % 4) * 2 + 1) * CELL, (4 + Math.floor(i / 4) + 0.54) * CELL, CELL * 1.8);
  });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  const rows = 8;
  t.userData.cell = (name) => {
    const i = LEGENDS.indexOf(name);
    if (i >= 0) return [(i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / rows, 1 / COLS, 1 / rows];
    const w = WIDE.indexOf(name);
    if (w < 0) throw new Error(`no legend ${name}`);
    return [((w % 4) * 2) / COLS, 1 - (5 + Math.floor(w / 4)) / rows, 2 / COLS, 1 / rows];
  };
  return t;
}
