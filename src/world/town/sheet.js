// One picture sheet for the plain version of the town: walls, roofs, whole windows and
// doors, vehicles and every sign, painted with the canvas. The weak tiers draw all of
// the town from it with a single lookup; the strong ones use it for what is far away.
//
// Surfaces are painted around a grey of 200 and tinted per vertex, like the tiling
// layers in textures.js. Pictures (windows, doors, signs) carry their own colours.
import { rng } from '../../core/math.js';
import { L } from './layers.js';
import { rects, signItems } from './signs.js';

const WIDTH = 2048, PAD = 6;

// How sharp each group is, in pixels per nominal pixel. Nominal: 64 a metre for
// surfaces, 96 for windows and doors, about 122 for shop signs.
const SCALE = {
  lite: { surface: 0.62, picture: 0.62, sign: 0.46 },
  low: { surface: 1, picture: 1, sign: 0.66 },
  medium: { surface: 0.4, picture: 0.4, sign: 0.3 },
  high: { surface: 0.4, picture: 0.4, sign: 0.3 },
};
const M = 64, W = 96;

const surfaces = [], pictures = [];
// Surface patch for a layer, `mw` by `mh` metres; drawn in metres, y down.
const surface = (key, mw, mh, draw) => surfaces.push({ key, mw, mh, w: mw * M, h: mh * M, draw: (g) => { g.save(); g.scale(M, M); draw(g, mw, mh); g.restore(); } });
const picture = (key, w, h, draw) => pictures.push({ key, w: w * W, h: h * W, draw: (g) => { g.save(); g.scale(W, W); draw(g, w, h); g.restore(); } });

let random = rng(5150);
const grey = (v) => { const q = Math.max(0, Math.min(255, Math.round(v * 200))); return `rgb(${q},${q},${q})`; };
const fill = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const dark = (a) => `rgba(20,17,14,${a})`;

// Blotches at three sizes, laid over a patch so nothing is ever quite even.
let noise = null;
function makeNoise() {
  const n = 128, c = surfaceFor(n, n);
  const g = c.getContext('2d'), data = g.createImageData(n, n), r = rng(77);
  for (let i = 0; i < n * n; i++) { const v = r(); data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = v > 0.5 ? 255 : 24; data.data[i * 4 + 3] = Math.abs(v - 0.5) * 2 * 255; }
  g.putImageData(data, 0, 0);
  return c;
}
function mottle(g, w, h, fine = 0.10, broad = 0.12) {
  g.save();
  g.imageSmoothingEnabled = true;
  g.globalAlpha = fine; g.drawImage(noise, 0, 0, 128, 128, 0, 0, w, h);
  g.globalAlpha = broad; g.drawImage(noise, 10, 20, 14, 9, 0, 0, w, h);
  g.globalAlpha = broad * 0.7; g.drawImage(noise, 60, 44, 34, 20, 0, 0, w, h);
  g.restore();
}
// Dirt run down from the top edge and splashed up at the foot.
function weather(g, w, h, amount = 1, tint = '70,58,44') {
  for (let i = 0; i < 16 * amount; i++) {
    const x = random() * w, len = h * random.range(0.15, 0.7), wide = random.range(0.02, 0.09), a = random.range(0.05, 0.2);
    const q = g.createLinearGradient(0, 0, 0, len);
    q.addColorStop(0, `rgba(${tint},${a})`); q.addColorStop(1, `rgba(${tint},0)`);
    g.fillStyle = q; g.fillRect(x, 0, wide, len);
  }
  const foot = g.createLinearGradient(0, h, 0, h - 0.55);
  foot.addColorStop(0, `rgba(58,50,36,${0.42 * amount})`); foot.addColorStop(0.4, `rgba(62,56,40,${0.2 * amount})`); foot.addColorStop(1, 'rgba(62,56,40,0)');
  g.fillStyle = foot; g.fillRect(0, h - 0.55, w, 0.55);
}

// ---- walls ---------------------------------------------------------------------
const lap = (g, w, h, y0 = 0) => {
  const row = 0.2275;
  for (let y = y0; y < h; y += row) {
    for (let x = 0; x < w;) { const len = random.range(1.6, 3.4); fill(g, grey(0.72 + 0.34 * random()), x, y, len, row); x += len; }
    for (let k = 0; k < 5; k++) fill(g, dark(0.10), random() * w, y + random() * row, random.range(0.3, 1.6), 0.018);
    fill(g, dark(0.62), 0, y + row - 0.03, w, 0.03);
  }
  for (let x = 0.2; x < w; x += 0.455) { fill(g, grey(0.86), x, 0, 0.035, h); fill(g, dark(0.4), x + 0.035, 0, 0.014, h); }
};
const vboard = (g, w, h) => {
  for (let x = 0; x < w; x += 0.182) { fill(g, grey(0.68 + 0.36 * random()), x, 0, 0.182, h); fill(g, dark(0.55), x, 0, 0.018, h); fill(g, dark(0.12), x + random.range(0.05, 0.13), 0, 0.012, h); }
};
const siding = (g, w, h) => {
  fill(g, grey(0.95), 0, 0, w, h);
  for (let y = 0, r = 0; y < h; y += 0.1517, r++) { for (let x = -(r % 2) * 0.11; x < w; x += 0.2275) if (random() < 0.4) fill(g, `rgba(${random() < 0.5 ? '255,255,255' : '40,34,28'},0.12)`, x, y, 0.2275, 0.1517); fill(g, dark(0.2), 0, y, w, 0.02); }
};
const corr = (g, w, h) => {
  for (let x = 0; x < w; x += 0.152) { const q = g.createLinearGradient(x, 0, x + 0.152, 0); q.addColorStop(0, grey(0.70)); q.addColorStop(0.45, grey(1.06)); q.addColorStop(1, grey(0.72)); g.fillStyle = q; g.fillRect(x, 0, 0.155, h); }
  // Rust where water stands: along the laps, under the eaves, at the foot.
  for (const y of [0, h * 0.34, h * 0.67]) {
    fill(g, dark(0.4), 0, y, w, 0.025);
    for (let i = 0; i < 13; i++) { const x = random() * w, len = random.range(0.1, y ? 0.55 : 0.9), q = g.createLinearGradient(0, y, 0, y + len); q.addColorStop(0, `rgba(118,64,34,${random.range(0.3, 0.8)})`); q.addColorStop(1, 'rgba(118,64,34,0)'); g.fillStyle = q; g.fillRect(x, y, random.range(0.05, 0.35), len); }
  }
  const foot = g.createLinearGradient(0, h, 0, h - 0.5); foot.addColorStop(0, 'rgba(96,54,30,0.75)'); foot.addColorStop(1, 'rgba(96,54,30,0)'); g.fillStyle = foot; g.fillRect(0, h - 0.5, w, 0.5);
};
const flat = (v) => (g, w, h) => { fill(g, grey(v), 0, 0, w, h); };
const WALLS = { [L.plaster]: flat(0.99), [L.lysin]: flat(0.94), [L.lap]: lap, [L.vboard]: vboard, [L.siding]: siding, [L.corr]: corr };
for (const [key, draw] of Object.entries(WALLS)) {
  surface(Number(key), 6.4, 3.0, (g, w, h) => { draw(g, w, h); mottle(g, w, h, 0.10, 0.10); weather(g, w, h, 1); });
  // The whole side of a house nobody comes near, with its windows painted on.
  surface(`${key}house`, 6.4, 5.4, (g, w, h) => {
    draw(g, w, h); mottle(g, w, h, 0.10, 0.12); weather(g, w, h, 1);
    const pane = (x, y, a, b, kind) => { g.save(); g.translate(x, y); windowPicture(g, a, b, { kind, frame: '#a9adae', cloth: '#a89878' }); g.restore(); };
    pane(0.9, 0.75, 1.65, 1.15, 2); pane(3.9, 0.85, 1.5, 1.05, 1); pane(1.1, 3.45, 1.0, 0.8, 5); pane(3.6, 3.25, 1.65, 1.2, 0);
  });
}
surface(L.concrete, 5, 2.4, (g, w, h) => { fill(g, grey(0.94), 0, 0, w, h); for (let x = 0; x < w; x += 1.8) fill(g, dark(0.22), x, 0, 0.015, h); for (let y = 0; y < h; y += 0.9) fill(g, dark(0.18), 0, y, w, 0.015); mottle(g, w, h, 0.14, 0.18); weather(g, w, h, 1.2); });
surface(L.block, 4.8, 1.6, (g, w, h) => {
  fill(g, grey(0.72), 0, 0, w, h);
  for (let y = 0, r = 0; y < h - 0.01; y += 0.2, r++) for (let x = -(r % 2) * 0.2; x < w; x += 0.4) fill(g, grey(0.86 + 0.16 * random()), x + 0.012, y + 0.012, 0.376, 0.176);
  mottle(g, w, h, 0.22, 0.16); weather(g, w, h, 1.4, '52,56,36');
});
surface(L.stone, 4.8, 2.4, (g, w, h) => {
  fill(g, grey(0.3), 0, 0, w, h);
  for (let y = 0; y < h;) {
    const tall = random.range(0.26, 0.42);
    for (let x = -random() * 0.3; x < w;) { const len = random.range(0.28, 0.62), t = 0.62 + 0.42 * random(); g.fillStyle = random() < 0.25 ? `rgb(${168 * t},${150 * t},${124 * t})` : grey(t); g.beginPath(); g.roundRect(x + 0.02, y + 0.015 + random() * 0.03, len - 0.035, tall - 0.035 - random() * 0.03, 0.07); g.fill(); x += len; }
    y += tall;
  }
  mottle(g, w, h, 0.16, 0.2);
  for (let i = 0; i < 26; i++) fill(g, `rgba(74,86,46,${random.range(0.1, 0.35)})`, random() * w, h * (0.3 + 0.7 * random()), random.range(0.1, 0.5), 0.05);
});
surface(L.shutter, 3, 2.5, (g, w, h) => { for (let y = 0; y < h; y += 0.075) { const q = g.createLinearGradient(0, y, 0, y + 0.075); q.addColorStop(0, grey(1.05)); q.addColorStop(0.7, grey(0.86)); q.addColorStop(1, grey(0.5)); g.fillStyle = q; g.fillRect(0, y, w, 0.076); } mottle(g, w, h, 0.05, 0.08); weather(g, w, h, 1.2, '110,64,36'); });
surface(L.ceramic, 4, 2.4, (g, w, h) => { fill(g, grey(0.92), 0, 0, w, h); for (let y = 0, r = 0; y < h; y += 0.1, r++) { for (let x = 0; x < w; x += 0.2) fill(g, grey(0.8 + 0.3 * random()), x + (r % 2) * 0.1, y, 0.19, 0.09); } mottle(g, w, h, 0.05, 0.08); weather(g, w, h, 0.7); });
// White lattice on dark tiles; painted in its own colours.
surface(L.namako, 5.4, 1.8, (g, w, h) => {
  fill(g, '#3d4147', 0, 0, w, h);
  for (let i = 0; i < 60; i++) fill(g, `rgba(${random() < 0.5 ? '90,96,104' : '20,22,26'},0.25)`, random() * w, random() * h, 0.3, 0.22);
  g.strokeStyle = '#cfcab9'; g.lineWidth = 0.062;
  for (let x = -h; x < w + h; x += 0.45) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke(); }
  mottle(g, w, h, 0.05, 0.1); weather(g, w, h, 0.8);
});
// ---- roofs ---------------------------------------------------------------------
surface(L.kawara, 8.5, 5.2, (g, w, h) => {
  const col = 0.265, row = 0.235;
  for (let y = 0; y < h; y += row) for (let x = 0; x < w; x += col) {
    const t = 0.80 + 0.24 * random();
    fill(g, grey(t), x, y, col, row); fill(g, grey(t * 1.22), x + 0.02, y, 0.07, row); fill(g, grey(t * 0.74), x + 0.11, y, 0.035, row);
    fill(g, dark(0.5), x, y + row - 0.035, col, 0.035);
  }
  mottle(g, w, h, 0.06, 0.16);
});
surface(L.seam, 7.3, 4.5, (g, w, h) => { fill(g, grey(0.96), 0, 0, w, h); mottle(g, w, h, 0.05, 0.16); for (let x = 0; x < w; x += 0.455) { fill(g, grey(1.12), x, 0, 0.03, h); fill(g, dark(0.45), x + 0.03, 0, 0.03, h); } weather(g, w, h, 1, '112,64,38'); });
// ---- ground and the rest ---------------------------------------------------------
surface(L.asphalt, 4, 4, (g, w, h) => { fill(g, grey(0.88), 0, 0, w, h); mottle(g, w, h, 0.26, 0.16); });
surface(L.slab, 4, 4, (g, w, h) => { fill(g, grey(0.95), 0, 0, w, h); mottle(g, w, h, 0.13, 0.18); for (let q = 0; q < 4; q += 1.333) { fill(g, dark(0.34), q, 0, 0.02, h); fill(g, dark(0.34), 0, q, w, 0.02); } });
surface(L.granite, 4, 4, (g, w, h) => { fill(g, grey(0.7), 0, 0, w, h); for (let y = 0, r = 0; y < h - 0.01; y += 0.5, r++) for (let x = -(r % 2) * 0.4; x < w; x += 0.8) fill(g, grey(0.86 + 0.16 * random()), x + 0.012, y + 0.012, 0.776, 0.476); mottle(g, w, h, 0.2, 0.12); });
surface(L.dirt, 4, 4, (g, w, h) => { fill(g, grey(0.82), 0, 0, w, h); mottle(g, w, h, 0.34, 0.24); });
surface(L.wood, 2, 2, (g, w, h) => { for (let y = 0; y < h; y += 0.125) fill(g, grey(0.75 + 0.3 * random()), 0, y, w, 0.118); mottle(g, w, h, 0.12, 0.08); });
surface(L.foliage, 2, 2, (g, w, h) => {
  fill(g, grey(0.4), 0, 0, w, h);
  for (let i = 0; i < 420; i++) { const x = random() * w, y = random() * h, t = 0.45 + 0.75 * random(); g.save(); g.translate(x, y); g.rotate(random() * 6.3); g.fillStyle = `rgb(${200 * t},${206 * t},${176 * t})`; g.beginPath(); g.ellipse(0, 0, 0.09, 0.042, 0, 0, 7); g.fill(); g.restore(); }
});
surface('flat', 0.25, 0.25, (g, w, h) => fill(g, 'rgb(200,200,200)', 0, 0, w, h));

// ---- windows and doors --------------------------------------------------------------
// `w` by `h` metres, frame included. Behind the glass: 0 a dim room, 1 lace, 2 curtains,
// 3 paper screens, 5 frosted, 6 a blind, 7 boarded up long ago.
function windowPicture(g, w, h, { kind = 0, frame = '#b4b8ba', cloth = '#a89878', lit = 0, sashes = 2, bars = false } = {}) {
  const f = 0.05;
  fill(g, frame, 0, 0, w, h); fill(g, dark(0.35), 0, 0, w, 0.02);
  for (let i = 0; i < sashes; i++) {
    const a = f + ((w - 2 * f) * i) / sashes, b = (w - 2 * f) / sashes, y = f, t = h - 2 * f;
    g.save(); g.beginPath(); g.rect(a, y, b, t); g.clip();
    const room = g.createLinearGradient(0, y, 0, y + t);
    room.addColorStop(0, lit ? '#5d4a32' : '#1b2024'); room.addColorStop(0.55, lit ? '#4d3b28' : '#262a2c'); room.addColorStop(1, lit ? '#3b2b1d' : '#30322f');
    g.fillStyle = room; g.fillRect(a, y, b, t);
    const folds = (x0, x1, c, alpha) => { g.globalAlpha = alpha; for (let x = x0; x < x1; x += 0.075) { fill(g, c, x, y, 0.076, t); fill(g, 'rgba(0,0,0,0.26)', x + 0.045, y, 0.028, t); } g.globalAlpha = 1; };
    if (kind === 1) folds(a, a + b, lit ? '#b3a27e' : '#8b8d88', 0.85);
    else if (kind === 2) { folds(a, a + b, '#6d706c', 0.6); if (i === 0) folds(a, a + b * 0.55, cloth, 1); else folds(a + b * 0.5, a + b, cloth, 1); }
    else if (kind === 3) { fill(g, lit ? '#c9b58c' : '#a89f8a', a, y, b, t); for (let x = a; x < a + b; x += 0.22) fill(g, '#3a2a1c', x, y, 0.022, t); for (let q = y; q < y + t; q += 0.3) fill(g, '#3a2a1c', a, q, b, 0.018); }
    else if (kind === 5) { fill(g, lit ? '#b0a080' : '#6f7a7a', a, y, b, t); g.globalAlpha = 0.2; g.drawImage(noise, 0, 0, 20, 20, a, y, b, t); g.globalAlpha = 1; }
    else if (kind === 6) for (let q = y; q < y + t; q += 0.05) { fill(g, '#94938a', a, q, b, 0.034); fill(g, '#4a4a45', a, q + 0.034, b, 0.016); }
    else if (kind === 7) { fill(g, '#3a3027', a, y, b, t); for (let x = a; x < a + b; x += 0.3) fill(g, random() < 0.4 ? '#574a38' : '#2a231c', x, y, 0.29, t); }
    // Sky in the pane, slanting, different in each sash.
    if (kind !== 5 && kind !== 3) {
      const q = g.createLinearGradient(a, y, a + b * 0.7, y + t);
      q.addColorStop(0, `rgba(176,198,214,${0.62 - 0.2 * i})`); q.addColorStop(0.36, `rgba(150,172,190,${0.34 - 0.1 * i})`); q.addColorStop(0.45, 'rgba(120,140,156,0.10)'); q.addColorStop(1, 'rgba(120,140,156,0.02)');
      g.fillStyle = q; g.fillRect(a, y, b, t);
    }
    fill(g, 'rgba(0,0,0,0.45)', a, y, b, 0.05);
    g.restore();
    if (i) { fill(g, frame, a - 0.028, y, 0.056, t); fill(g, dark(0.35), a + 0.028, y, 0.012, t); }
    if (bars) { for (let q = 1; q < 3; q++) fill(g, frame, a, y + (t * q) / 3 - 0.014, b, 0.028); fill(g, frame, a + b / 2 - 0.014, y, 0.028, t); }
  }
  fill(g, 'rgba(255,255,255,0.35)', 0, h - 0.03, w, 0.02);
}
const ALU = '#aeb2b3', BRONZE = '#54443a', PALE = '#d6d4cb', TIMBER = '#4a3728';
for (const [key, o] of Object.entries({
  alu0: { kind: 0, frame: ALU }, alu1: { kind: 1, frame: ALU }, alu2a: { kind: 2, frame: ALU, cloth: '#8c7650' }, alu2b: { kind: 2, frame: ALU, cloth: '#566a62' }, alu2c: { kind: 2, frame: ALU, cloth: '#8a4a3c' },
  alu6: { kind: 6, frame: ALU }, alu7: { kind: 7, frame: ALU }, aluLit: { kind: 1, frame: ALU, lit: 1 },
  bro0: { kind: 0, frame: BRONZE }, bro1: { kind: 1, frame: BRONZE }, bro2: { kind: 2, frame: BRONZE, cloth: '#7d6a4c' }, broLit: { kind: 1, frame: BRONZE, lit: 1 },
  pale0: { kind: 0, frame: PALE }, pale1: { kind: 1, frame: PALE }, wood0: { kind: 0, frame: TIMBER, bars: true }, wood1: { kind: 1, frame: TIMBER, bars: true }, wood7: { kind: 7, frame: TIMBER, bars: true },
})) picture(key, 1.75, 1.25, (g, w, h) => windowPicture(g, w, h, o));
picture('small5', 0.85, 0.65, (g, w, h) => windowPicture(g, w, h, { kind: 5, frame: ALU }));
picture('small5b', 0.85, 0.65, (g, w, h) => windowPicture(g, w, h, { kind: 5, frame: BRONZE }));
picture('school', 3.4, 1.75, (g, w, h) => windowPicture(g, w, h, { kind: 0, frame: ALU, sashes: 4 }));

const slide = (frame, lit, bars) => (g, w, h) => {
  windowPicture(g, w, h, { kind: 5, frame, lit });
  for (let i = 0; i < 2; i++) { const a = 0.05 + (i * (w - 0.1)) / 2; fill(g, frame, a, h - 0.46, (w - 0.1) / 2, 0.42); fill(g, dark(0.25), a, h - 0.46, (w - 0.1) / 2, 0.02); for (let q = 1; q < bars; q++) fill(g, frame, a + ((w - 0.1) / 2 * q) / bars - 0.01, 0.05, 0.02, h - 0.5); fill(g, frame, a, h * 0.45, (w - 0.1) / 2, 0.04); }
  fill(g, dark(0.4), w / 2 - 0.01, 0.04, 0.02, h - 0.05);
};
picture('slideBronze', 1.75, 2.0, slide(BRONZE, 0, 5)); picture('slideAlu', 1.75, 2.0, slide('#8f9495', 0, 5)); picture('slideWood', 1.75, 2.0, slide('#5a4232', 0, 8)); picture('slideLit', 1.75, 2.0, slide('#5a4232', 1, 8));
const leaf = (c) => (g, w, h) => { fill(g, '#7f7c76', 0, 0, w, h); fill(g, c, 0.05, 0.05, w - 0.1, h - 0.05); mottle(g, w, h, 0.05, 0.05); fill(g, '#7f8a8a', w * 0.62, 0.35, w * 0.16, h - 0.8); fill(g, '#c9cbc9', 0.12, h - 1.2, 0.04, 0.38); fill(g, dark(0.4), 0.05, 0.05, w - 0.1, 0.05); };
picture('doorBrown', 0.9, 2.05, leaf('#5b4030')); picture('doorDark', 0.9, 2.05, leaf('#3f403f'));
picture('doorStore', 1.4, 2.1, (g, w, h) => { for (let x = 0; x < w; x += 0.175) { const t = random(); fill(g, `rgb(${Math.round(58 + t * 22)},${Math.round(46 + t * 17)},${Math.round(36 + t * 13)})`, x, 0, 0.17, h); } for (const y of [0.4, h - 0.45]) fill(g, '#1b1a19', 0, y, w, 0.08); fill(g, '#1b1a19', w / 2 - 0.09, h * 0.48, 0.18, 0.2); });
const lattice = (lit) => (g, w, h) => { fill(g, lit ? '#94774e' : '#4b443a', 0, 0, w, h); for (let x = 0; x < w; x += 0.09) { fill(g, '#54402e', x, 0, 0.045, h); fill(g, dark(0.45), x + 0.045, 0, 0.014, h); } for (const y of [0, h * 0.36, h - 0.08]) fill(g, '#4a3727', 0, y, w, 0.08); };
picture('lattice', 2.4, 1.7, lattice(0)); picture('latticeLit', 2.4, 1.7, lattice(1));

// Shop fronts: posts, a riser, two sliding doors, and what stands behind the glass.
function goods(g, x, y, w, h, tones) {
  const row = 0.36;
  for (let v = y; v < y + h - 0.1; v += row) { fill(g, '#6f675a', x, v + row - 0.05, w, 0.05); for (let u = x; u < x + w;) { const c = random.pick(tones), k = random.range(0.08, 0.2); fill(g, c, u, v + random.range(0.04, 0.12), k * 0.92, row - 0.1); u += k; } }
}
const TONES = ['#8f3a2c', '#a8843c', '#b9b09a', '#3f6a48', '#35567a', '#c9c2ae', '#6a4630', '#a3542f'];
const front = (frame, inside, bays = 6) => (g, w, h) => {
  fill(g, '#2a2621', 0, 0, w, h); inside(g, w, h);
  const q = g.createLinearGradient(0, 0, w * 0.5, h); q.addColorStop(0, 'rgba(178,200,214,0.42)'); q.addColorStop(0.4, 'rgba(150,172,190,0.10)'); q.addColorStop(1, 'rgba(150,172,190,0.03)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  for (let i = 0; i <= bays; i++) fill(g, frame, (w * i) / bays - 0.035, 0, 0.07, h);
  for (let i = 0; i < bays; i++) fill(g, frame, (w * i) / bays, h - (i === 2 || i === 3 ? 0.24 : 0.5), w / bays, 0.5);
  fill(g, frame, 0, h - 2.0, w, 0.05); fill(g, frame, 0, 0, w, 0.07); fill(g, dark(0.4), 0, 0.07, w, 0.08);
};
const shelves = (g, w, h) => { fill(g, '#8f7f62', 0, 0, w, h); fill(g, '#e9ddb8', 0.4, 0.22, w - 0.8, 0.07); goods(g, 0.1, 0.55, w - 0.2, h - 0.9, TONES); };
const parlour = (g, w, h) => { fill(g, '#6d5236', 0, 0, w, h); fill(g, '#efd9a4', w * 0.3, 0.35, 0.3, 0.16); fill(g, '#efd9a4', w * 0.7, 0.35, 0.3, 0.16); fill(g, '#40301f', 0, h * 0.6, w, h * 0.4); for (let x = 0.4; x < w; x += 1.1) fill(g, '#80603c', x, h * 0.56, 0.6, 0.5); };
picture('shopGoods', 5.8, 2.35, front('#a5a9aa', shelves)); picture('shopRoom', 5.8, 2.35, front('#6a5646', parlour)); picture('shopDark', 5.8, 2.35, front('#8d9192', (g, w, h) => { fill(g, '#26292a', 0, 0, w, h); goods(g, 0.4, h * 0.5, w * 0.5, 0.7, ['#3b3a34', '#4a4438', '#2f3a3a']); }));
picture('koban', 2.8, 2.2, front('#8f9698', (g, w, h) => { fill(g, '#c8c6b6', 0, 0, w, h); fill(g, '#fff8e2', 0.3, 0.12, w - 0.6, 0.08); fill(g, '#5a6a78', 0.3, h * 0.55, 1.4, 0.55); fill(g, '#34506e', 1.9, h * 0.25, 0.5, 0.7); fill(g, '#ece6d2', 0.5, 0.4, 0.9, 0.6); }, 3));
const stall = (back, stock) => (g, w, h) => {
  fill(g, '#7d735f', 0, 0, w, h); fill(g, '#fff0c8', w * 0.18, 0.1, w * 0.64, 0.09); goods(g, 0.2, 0.4, w - 0.4, 0.95, TONES); fill(g, back, 0, h * 0.58, w, h * 0.42); fill(g, dark(0.3), 0, 0, w, 0.09);
  for (let i = 0; i < 8; i++) { const x = 0.15 + (i * (w - 0.3)) / 8; fill(g, '#8a6d4a', x, h - 0.8, (w - 0.5) / 8, 0.8); fill(g, stock[i % stock.length], x + 0.03, h - 1.02, (w - 0.8) / 8, 0.3); for (let k = 0; k < 7; k++) fill(g, 'rgba(255,255,255,0.22)', x + 0.05 + k * 0.075, h - 1.0 + (k % 2) * 0.1, 0.05, 0.05); }
};
picture('stallFruit', 5.6, 2.35, stall('#4a3a28', ['#d8822a', '#a83226', '#4d8a34', '#c07a3a'])); picture('stallFish', 5.6, 2.35, stall('#2a3a44', ['#c6d2d6', '#8fa4b0', '#dfe6e6']));
picture('konbini', 13.6, 2.85, (g, w, h) => {
  fill(g, '#d9d4c2', 0, 0, w, h); for (let x = 0.5; x < w - 1; x += 1.6) fill(g, '#fffbe8', x, 0.14, 1.2, 0.08);
  goods(g, 0.4, 0.75, w - 0.8, 1.3, ['#c8372d', '#2c6fb8', '#e9b52c', '#3b8f54', '#f0efe8', '#6a3d24', '#e2793a']); fill(g, '#b9b2a0', 0, h - 0.55, w, 0.55);
  for (let i = 0; i <= 9; i++) fill(g, '#c2c5c4', (w * i) / 9 - 0.04, 0, 0.08, h); fill(g, '#c2c5c4', 0, h - 0.1, w, 0.1); fill(g, '#c2c5c4', 0, 0.55, w, 0.06);
  const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(170,192,208,0.30)'); q.addColorStop(0.5, 'rgba(170,192,208,0.04)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
});

// ---- the train ---------------------------------------------------------------------------
const pane = (g, x, y, w, h) => { fill(g, '#15191b', x - 0.03, y - 0.03, w + 0.06, h + 0.06); const q = g.createLinearGradient(x, y, x, y + h); q.addColorStop(0, '#6f818c'); q.addColorStop(0.5, '#333d44'); q.addColorStop(1, '#22292e'); g.fillStyle = q; g.fillRect(x, y, w, h); };
picture('trainSide', 18, 3.0, (g, w, h) => {
  fill(g, '#d9d3bd', 0, 0, w, h); fill(g, '#a03a26', 0, h * 0.52, w, h * 0.3); fill(g, '#e6e0cb', 0, h * 0.62, w, 0.06); fill(g, '#2a2a2a', 0, h - 0.35, w, 0.35);
  for (let i = 0; i < 9; i++) { const x = 1.9 + i * 1.62; if (i === 0 || i === 8) { fill(g, '#8a3222', x - 0.1, 0.35, 1.2, h - 0.75); pane(g, x + 0.1, 0.55, 0.8, 0.9); } else pane(g, x, 0.6, 1.25, 0.85); }
  weather(g, w, h, 1.4, '80,52,34');
});
picture('trainFront', 2.8, 3.0, (g, w, h) => { fill(g, '#d9d3bd', 0, 0, w, h); fill(g, '#a03a26', 0, h * 0.52, w, h * 0.32); pane(g, 0.2, 0.55, 0.72, 0.85); pane(g, w - 0.92, 0.55, 0.72, 0.85); pane(g, 1.04, 0.5, 0.72, 0.95); for (const x of [0.4, w - 0.65]) { fill(g, '#f4efd8', x, h * 0.62, 0.25, 0.2); fill(g, '#8a1f18', x, h * 0.72, 0.25, 0.1); } fill(g, '#2a2a2a', 0, h - 0.4, w, 0.4); });

const surfaceFor = (w, h) => { if (typeof document === 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// What goes where; the same on both sides of the worker.
function arrange(tier) {
  const k = SCALE[tier], jobs = [];
  for (const q of surfaces) jobs.push({ q, w: Math.ceil(q.w * k.surface), h: Math.ceil(q.h * k.surface), kind: 0 });
  for (const q of pictures) jobs.push({ q, w: Math.ceil(q.w * k.picture), h: Math.ceil(q.h * k.picture), kind: 1 });
  // Small print is never read at this size, so small items shrink with the big ones.
  for (const q of signItems) jobs.push({ q, w: Math.max(4, Math.ceil(q.w * k.sign)), h: Math.max(4, Math.ceil(q.h * k.sign)), kind: 2 });
  jobs.sort((a, b) => b.h - a.h || b.w - a.w);
  let x = 0, y = 0, shelf = 0;
  for (const j of jobs) {
    if (x + j.w + PAD > WIDTH) { x = 0; y += shelf; shelf = 0; }
    j.x = x + PAD / 2; j.y = y + PAD / 2;
    x += j.w + PAD; shelf = Math.max(shelf, j.h + PAD);
  }
  return { jobs, height: Math.ceil((y + shelf) / 32) * 32 };
}

/** Paints the sheet; `flip` stands it on its head, as an image from a worker has to be. */
export function paintSheet(tier, flip = false) {
  random = rng(5150);
  noise = makeNoise();
  const { jobs, height } = arrange(tier), canvas = surfaceFor(WIDTH, height), g = canvas.getContext('2d');
  if (flip) { g.translate(0, height); g.scale(1, -1); }
  fill(g, '#8a8780', 0, 0, WIDTH, height);
  for (const j of jobs) {
    g.save();
    g.beginPath(); g.rect(j.x - PAD / 2, j.y - PAD / 2, j.w + PAD, j.h + PAD); g.clip();
    // Stretched a little past its edges, so that a smaller picture never picks up a neighbour.
    g.translate(j.x - PAD / 2, j.y - PAD / 2);
    g.scale((j.w + PAD) / j.q.w, (j.h + PAD) / j.q.h);
    j.q.draw(g, j.q.w, j.q.h);
    g.restore();
  }
  return canvas;
}

/**
 * Where everything on the sheet is. `replace` puts the signs into `rects` too, for tiers
 * that have no sign atlas of their own.
 *   surface(layer) → { rect, mw, mh }   picture(name) → rect   sign(rect) → rect
 */
export function planSheet(tier, { replace = false } = {}) {
  const { jobs, height } = arrange(tier), layers = new Map(), names = new Map(), signs = new Map();
  for (const j of jobs) {
    const e = 0.75, rect = [(j.x + e) / WIDTH, 1 - (j.y + j.h - e) / height, (j.x + j.w - e) / WIDTH, 1 - (j.y + e) / height];
    if (j.kind === 0) layers.set(j.q.key, { rect, mw: j.q.mw, mh: j.q.mh });
    else if (j.kind === 1) names.set(j.q.key, rect);
    else if (replace) rects[j.q.name] = rect;
    else signs.set(rects[j.q.name], rect);
  }
  layers.set(L.kawaraNear, layers.get(L.kawara));
  const { rect: q } = layers.get('flat'), spot = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2];
  return { width: WIDTH, height, spot, surface: (layer) => layers.get(layer), picture: (name) => names.get(name), sign: (rect) => signs.get(rect) ?? rect };
}
