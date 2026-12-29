// Shrine and temple: torii, guardian dogs, stone lanterns, halls, gate, graves.
import { L, S } from './mesher.js';
import { rects } from './signs.js';
import { SPRAY, leavesOf } from './plants.js';
import { roof, roofProxy } from './roofs.js';
import { BARE, lantern } from './parts.js';
import { bar, drum, facets, loft, soft } from '../props/shapes.js';

const VERMILION = 0xb8341f, STONE = 0xaba79b;

export function torii(m, lod, { w = 3.6, h = 4.2, stone = false, name = true } = {}) {
  const layer = stone ? L.granite : L.paint, tint = stone ? STONE : VERMILION, gloss = stone ? 0 : 0.15, r = w * 0.042, half = w / 2;
  m.age = stone ? 0.8 : 0.5;
  const sides = lod ? 6 : 20;
  for (const s of [-1, 1]) {
    m.style(layer, tint, gloss).shade(1, 0.8);
    m.tube([s * (half + 0.12), -0.3, 0], [s * half, h * 0.93, 0], r * 1.12, sides, r * 0.95);
    m.style(stone ? L.granite : L.paint, stone ? STONE : 0x1c1b1b).cylinder(s * (half + 0.115), -0.1, 0, r * 1.45, 0.3, r * 1.35, sides);
  }
  m.style(layer, tint, gloss).shade(0.95);
  if (lod) m.box(-half - 0.55, h * 0.70, -r * 0.8, half + 0.55, h * 0.70 + r * 2.1, r * 0.8); // tie beam
  else { soft(m, -half - 0.55, h * 0.70, -r * 0.8, half + 0.55, h * 0.70 + r * 2.1, r * 0.8, 0.014); for (const s of [-1, 1]) for (const e of [-1, 1]) soft(m, s * half + e * r * 1.35 - r * 0.3, h * 0.70 + r * 2.1, -r * 0.55, s * half + e * r * 1.35 + r * 0.3, h * 0.70 + r * 2.6, r * 0.55, 0.01, { skip: S.bottom }); } // and its wedges
  // Upper beams curve up to their tips.
  const n = lod ? 4 : 12, reach = half + w * 0.19;
  for (const [y0, tall, deep, colour] of [[h * 0.90, r * 1.7, r * 1.15, tint], [h * 0.90 + r * 1.7, r * 1.6, r * 1.5, tint], [h * 0.90 + r * 3.3, r * 0.6, r * 1.75, stone ? STONE : 0x26282a]]) {
    m.style(layer, colour, gloss);
    const lift = (x) => 0.055 * w * Math.abs(x / reach) ** 2.6;
    m.push(0, y0, 0);
    for (let i = 0; i < n; i++) {
      const a = -reach + (2 * reach * i) / n, b = -reach + (2 * reach * (i + 1)) / n, A = lift(a), B = lift(b);
      m.shade(0.95).face([a, A, deep], [b, B, deep], [b, B + tall, deep], [a, A + tall, deep]);
      m.face([b, B, -deep], [a, A, -deep], [a, A + tall, -deep], [b, B + tall, -deep]);
      m.shade(1).face([a, A + tall, deep], [b, B + tall, deep], [b, B + tall, -deep], [a, A + tall, -deep]);
      m.shade(0.5).face([a, A, -deep], [b, B, -deep], [b, B, deep], [a, A, deep]);
    }
    m.pop();
    m.push(0, y0 + lift(reach), 0); m.right(-deep, 0, deep, tall, reach); m.left(-deep, 0, deep, tall, -reach); m.pop();
  }
  m.style(layer, tint, gloss).box(-r * 0.9, h * 0.70 + r * 2.1, -r * 0.6, r * 0.9, h * 0.90, r * 0.6);
  if (name) { m.picture(rects.shrineName, -0.2, h * 0.72 + r, 0.2, h * 0.72 + r + 0.62, r * 0.6 + 0.12); m.style(L.wood, 0x2b1d14).box(-0.23, h * 0.72 + r - 0.03, r * 0.5, 0.23, h * 0.72 + r + 0.65, r * 0.6 + 0.115, S.front); }
}

// Twisted rice-straw rope with paper streamers, between x0 and x1.
export function rope(m, lod, x0, x1, y, z, thick = 0.07) {
  const at = (t) => [x0 + (x1 - x0) * t, y - 0.22 * 4 * t * (1 - t), z], fat = (t) => thick * (0.45 + 0.9 * Math.sin(Math.PI * t));
  m.age = 0.3;
  m.style(lod ? L.fabric : L.wood, lod ? 0xc9b27a : 0xe2cc94).shade(0.95);
  // Three strands laid round each other: a trefoil that turns on its way along.
  const n = lod ? 8 : 60, sides = lod ? 5 : 18, twist = (x1 - x0) * 5.2; let before = -1;
  for (let i = 0; i <= n; i++) {
    const t = i / n, [x, cy] = at(t), r = fat(t), first = m.count;
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2, w = 3 * (a - twist * t), k = lod ? 0.9 : 0.6 + 0.4 * Math.abs(Math.cos(w / 2)), slope = lod ? 0 : (0.4 * 1.5 * Math.sin(w / 2) * Math.sign(Math.cos(w / 2))) / k, c = Math.cos(a), s = Math.sin(a);
      // Leaning normals: across the groove, and a little along the lay.
      m.vertex(x, cy + s * r * k, z + c * r * k, -slope * 0.7, s + c * slope, c - s * slope, (a - twist * t) * 0.09, t * (x1 - x0) * 1.3 + a * 0.12, 255 * (0.3 + 0.68 * ((k - 0.6) / 0.4) ** 0.7));
    }
    if (before >= 0) for (let j = 0; j < sides; j++) m.quad(before + j, before + j + 1, first + j + 1, first + j);
    before = first;
  }
  if (lod) return;
  for (const [t, yaw] of [[0, -Math.PI / 2], [1, Math.PI / 2]]) { const [x, py] = at(t); m.push(x, py, z, yaw); drum(m, 0, 0, [[fat(t) * 0.95, -0.03], [fat(t) * 0.8, 0.05], [fat(t) * 0.55, 0.12]], 12); m.pop(); }
  for (const t of [0.12, 0.88]) { const [x, py] = at(t); m.shade(0.9, 0.6).lathe(x, z, [[thick * 0.95, py - 0.42], [thick * 0.62, py - 0.2], [thick * 0.4, py - 0.06]], 12, false); m.style(L.paint, 0xb8342a, 0.1).lathe(x, z, [[thick * 0.5, py - 0.12], [thick * 0.52, py - 0.1], [thick * 0.47, py - 0.08]], 12, false); m.style(L.wood, 0xe2cc94); }
  // Folded paper: four leaves, each hung from the side of the one above.
  for (const t of [0.26, 0.42, 0.58, 0.74]) {
    const [x, py] = at(t); m.style(L.plaster, 0xf6f4ec);
    for (let k = 0; k < 4; k++) { const a = x - 0.07 + 0.045 * k, top = py - 0.06 - k * 0.085, q = z + thick * 0.6 + (k % 2 ? 0.012 : -0.004); m.shade(k % 2 ? 0.82 : 1).face([a, top - 0.13, q + 0.012], [a + 0.075, top - 0.115, q - 0.004], [a + 0.075, top + 0.015, q - 0.012], [a, top, q]); m.shade(0.6).face([a + 0.075, top - 0.115, q - 0.006], [a, top - 0.13, q + 0.01], [a, top, q - 0.002], [a + 0.075, top + 0.015, q - 0.014]); }
  }
}

export function stoneLantern(m, lod, { h = 1.9, lit = 0.9 } = {}) {
  const k = h / 1.9, n = 6;
  if (m.plain) {
    m.style(L.concrete, STONE).shade(0.9, 0.65);
    m.box(-0.3 * k, -0.2, -0.3 * k, 0.3 * k, 0.2 * k, 0.3 * k, S.bottom | (lod > 1 ? S.back : 0)); m.box(-0.12 * k, 0.2 * k, -0.12 * k, 0.12 * k, 1.05 * k, 0.12 * k, S.top | S.bottom);
    m.box(-0.22 * k, 1.05 * k, -0.22 * k, 0.22 * k, 1.5 * k, 0.22 * k, S.top | S.bottom);
    m.style(L.plaster, 0xffcf8a, 0, lit).shade(1); m.lift = 1; for (const yaw of [0, Math.PI / 2, -Math.PI / 2]) { m.push(0, 0, 0, yaw).front(-0.09 * k, 1.2 * k, 0.09 * k, 1.42 * k, 0.225 * k); m.pop(); } m.lift = 0;
    m.style(L.concrete, 0xa39f92).shade(1); for (let i = 0; i < 4; i++) { m.push(0, 0, 0, (i * Math.PI) / 2).triangle([-0.42 * k, 1.5 * k, 0.42 * k], [0.42 * k, 1.5 * k, 0.42 * k], [0, 1.9 * k, 0]); m.pop(); }
    return;
  }
  m.age = 0.85;
  m.style(L.granite, STONE).shade(0.95, 0.7);
  if (!lod) { m.push(); m.scale(k); carved(m, lit); m.pop(); return; }
  m.lathe(0, 0, [[0.36 * k, -0.2], [0.36 * k, 0.12 * k], [0.25 * k, 0.24 * k]], n);
  m.lathe(0, 0, [[0.13 * k, 0.24 * k], [0.12 * k, 0.6 * k], [0.13 * k, 1.0 * k]], 6, false);
  m.lathe(0, 0, [[0.13 * k, 1.0 * k], [0.31 * k, 1.12 * k], [0.31 * k, 1.19 * k]], n);
  m.box(-0.18 * k, 1.19 * k, -0.18 * k, 0.18 * k, 1.5 * k, 0.18 * k, S.top | S.bottom);
  m.style(L.plaster, 0xffcf8a, 0, lit * 1.8);
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { m.push(0, 0, 0, yaw).front(-0.09 * k, 1.25 * k, 0.09 * k, 1.44 * k, 0.183 * k); m.pop(); }
  m.style(L.granite, 0xa39f92).shade(1);
  m.lathe(0, 0, [[0.2 * k, 1.5 * k], [0.46 * k, 1.53 * k], [0.44 * k, 1.58 * k], [0.16 * k, 1.72 * k], [0.07 * k, 1.76 * k]], n);
  m.lathe(0, 0, [[0.07 * k, 1.76 * k], [0.1 * k, 1.83 * k], [0.02 * k, 1.95 * k]], 5);
}

// The same lantern as its mason left it, 1.95 m tall: plinth, ringed shaft, table, a fire
// box with a window in every face, a roof with curling corners and the bud on top.
function carved(m, lit) {
  facets(m, [[0.4, -0.2], [0.4, 0.075], [0.385, 0.09], [0.3, 0.09], [0.3, 0.13], [0.285, 0.145], [0.24, 0.165], [0.19, 0.215], [0.15, 0.225]], 6);
  m.lathe(0, 0, [[0.158, 0.215], [0.162, 0.245], [0.134, 0.27], [0.127, 0.565], [0.146, 0.58], [0.151, 0.605], [0.146, 0.63], [0.127, 0.645], [0.134, 0.965], [0.16, 0.985], [0.156, 1.02]], 14, false);
  m.shade(0.95, 0.6); facets(m, [[0.15, 1.01], [0.2, 1.03], [0.28, 1.085], [0.325, 1.115], [0.34, 1.13], [0.34, 1.175], [0.328, 1.188], [0.25, 1.19], [0.25, 1.215], [0.02, 1.216]], 6);
  // Fire box: corner posts, sill and head, a paper screen glowing from its middle.
  const e = 0.19, post = 0.05;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) soft(m, sx * e - (sx > 0 ? post : 0), 1.21, sz * e - (sz > 0 ? post : 0), sx * e + (sx > 0 ? 0 : post), 1.505, sz * e + (sz > 0 ? 0 : post), 0.009, { skip: S.top | S.bottom });
  for (let i = 0; i < 4; i++) {
    m.push(0, 0, 0, (i * Math.PI) / 2); m.style(L.granite, STONE).shade(0.95, 0.75); const a = e - post + 0.004;
    for (const [y0, y1] of [[1.21, 1.262], [1.448, 1.505]]) bar(m, -a, y0, e - 0.06, a, y1, e - 0.008, 0.008);
    const heart = [0, 1.34, e - 0.05], rim = [[-a, 1.255], [0, 1.255], [a, 1.255], [a, 1.355], [a, 1.455], [0, 1.455], [-a, 1.455], [-a, 1.355]];
    m.style(L.plaster, 0xffd796, 0, lit * 1.9); const c = m.vertex(...heart, 0, 0, 1, 0, 0); m.style(L.plaster, 0xf0b468, 0, lit * 0.75); for (const [x, y] of rim) m.vertex(x, y, e - 0.05, 0, 0, 1, x, y); for (let j = 0; j < 8; j++) m.tri(c, c + 1 + j, c + 1 + ((j + 1) % 8));
    m.style(L.wood, 0x4a382a).shade(0.7); bar(m, -0.007, 1.26, e - 0.05, 0.007, 1.45, e - 0.036, 0.002); for (const y of [1.315, 1.385]) bar(m, -a, y, e - 0.05, a, y + 0.012, e - 0.039, 0.002);
    m.pop();
  }
  m.style(L.granite, 0xa39f92).shade(1, 0.5);
  facets(m, [[0.17, 1.5], [0.3, 1.495], [0.47, 1.5], [0.485, 1.515], [0.478, 1.558], [0.455, 1.572], [0.33, 1.605], [0.22, 1.66], [0.14, 1.72], [0.105, 1.755], [0.02, 1.756]], 6, { curl: [0, 0.01, 0.055, 0.06, 0.07, 0.065, 0.02, 0.004, 0, 0, 0] });
  m.shade(1, 0.7).lathe(0, 0, [[0.088, 1.752], [0.108, 1.775], [0.07, 1.8], [0.068, 1.812], [0.094, 1.85], [0.082, 1.9], [0.045, 1.93], [0.003, 1.968]], 12, false);
}

// Seated guardian dog on a stepped plinth; `open` for the one with its mouth open.
export function komainu(m, lod, { mirror = 1, open = false } = {}) {
  m.age = 0.8;
  m.style(L.granite, STONE).shade(0.95, 0.75);
  for (const [x, y0, y1, z, skip] of [[0.5, -0.4, 0.32, 0.65, S.bottom], [0.4, 0.32, 0.95, 0.55, S.bottom], [0.45, 0.95, 1.08, 0.6, 0]]) if (lod) m.box(-x, y0, -z, x, y1, z, skip); else soft(m, -x, y0, -z, x, y1, z, 0.016, { skip });
  m.push(0, 1.08, 0);
  if (lod > 1) { m.style(L.granite, 0xb5b1a5); m.box(-0.2, 0, -0.45, 0.2, 0.42, 0.12, S.bottom); m.box(-0.17, 0, 0.12, 0.17, 0.62, 0.3, S.bottom); m.box(-0.19, 0.6, -0.08, 0.19, 0.98, 0.34); m.pop(); return; }
  const b = (x, y, z, rx, ry, rz) => m.ball(x * mirror, y, z, rx, ry, rz, lod ? 6 : 14, lod ? 4 : 9);
  m.style(L.granite, 0xb5b1a5);
  b(0, 0.26, -0.18, 0.21, 0.25, 0.27); b(0, 0.44, 0.02, 0.19, 0.29, 0.2); // haunch, chest
  for (const s of [-1, 1]) { b(s * 0.17, 0.15, -0.12, 0.09, 0.16, 0.2); m.tube([s * 0.11, 0, 0.2], [s * 0.12, 0.42, 0.1], 0.06, lod ? 4 : 8, 0.075); b(s * 0.11, 0.04, 0.25, 0.075, 0.045, 0.1); }
  b(0.05, 0.78, 0.09, 0.19, 0.18, 0.19); // head, turned a little
  b(0.09, 0.72, 0.26, 0.12, 0.08, 0.1);
  if (open) { m.style(L.granite, 0x5c574c); b(0.10, 0.665, 0.29, 0.08, 0.035, 0.08); m.style(L.granite, 0xb5b1a5); b(0.09, 0.625, 0.24, 0.1, 0.035, 0.09); }
  if (!lod) {
    for (let i = 0; i < 16; i++) { const a = i * 2.399, v = 0.52 + 0.026 * i, q = 0.2 - 0.004 * i; b(Math.cos(a) * q, v, Math.sin(a) * q - 0.03, 0.062, 0.062, 0.062); } // curls
    for (const s of [-1, 1]) b(0.05 + s * 0.14, 0.92, 0.05, 0.04, 0.075, 0.03);
    m.style(L.granite, 0x47433b); for (const s of [-1, 1]) b(0.09 + s * 0.085, 0.815, 0.245, 0.022, 0.018, 0.02);
    m.style(L.granite, 0xb5b1a5);
  }
  b(0, 0.55, -0.4, 0.09, 0.27, 0.08); b(0, 0.8, -0.36, 0.07, 0.1, 0.07); // tail
  m.pop();
}

// Timber hall under a great curved roof. Origin: middle of the front at ground level.
export function hall(m, lod, { w = 6, d = 5, floor = 0.75, h = 3.0, roofTint = 0x5f7f70, style = 'kawara', over = 1.5, pitch = 0.62, wood = 0x6d4c35, plaster = 0xe9e0cc, shrine = true, big = 1.6 } = {}) {
  const veranda = 0.95, bays = Math.max(3, Math.round(w / 1.9)), top = floor + h, near = !lod, timber = (ao = 0.85, low = ao * 0.8) => m.style(L.wood, wood, 0.06).shade(ao, low);
  m.age = 0.55;
  m.style(L.granite, STONE).shade(0.8, 0.65);
  if (near) platform(m, -w / 2 - 1.1, -d - 1.0, w / 2 + 1.1, 1.1); else m.box(-w / 2 - 1.1, -0.6, -d - 1.0, w / 2 + 1.1, 0.16, 1.1, S.bottom);
  // Raised floor with a gallery on three sides.
  if (near) gallery(m, w, d, floor, veranda, bays, timber);
  else { m.style(L.wood, wood).shade(0.75); m.box(-w / 2 - veranda, floor - 0.16, -d, w / 2 + veranda, floor, veranda); }
  m.style(L.wood, 0x3d2c20).shade(0.35); m.front(-w / 2, 0.16, w / 2, floor - 0.16, -0.05); m.right(-d, 0.16, 0, floor - 0.16, w / 2 - 0.05); m.left(-d, 0.16, 0, floor - 0.16, -w / 2 + 0.05);
  // Walls between round posts.
  const face = (len, front) => {
    // Up into the roof: its hollow curve leaves a slit over the plate that the sky shows through.
    m.style(L.plaster, plaster).shade(0.42, 0.75).front(-len / 2, floor + 2.05, len / 2, top, 0); m.shade(0.3).front(-len / 2, top, len / 2, top + 0.13 + (pitch * 0.42 * over * over) / (d / 2 + over), -0.01);
    m.style(L.vboard, wood).shade(0.6, 0.75);
    const n = front ? bays : Math.max(2, Math.round(len / 2)), bay = len / n, in1 = near ? 0.12 : 0, in2 = near ? 0.1 : 0; // the flat posts of the simple levels hide no gap
    for (let i = 0; i < n; i++) {
      const a = -len / 2 + i * bay, mid = front && Math.abs(i - (n - 1) / 2) < 1;
      if (front) {
        m.shade(0.55, 0.7).pane(a + in1, floor + 0.55, a + bay - in1, floor + 1.95, -0.045, { kind: near ? 3 + BARE : 3, light: mid ? 1.3 : 0.5, seed: 0.2, floor });
        if (near) { timber(0.75, 0.65); for (const s of [0, 1]) shoji(m, a + 0.12 + (s * (bay - 0.24)) / 2, a + 0.12 + ((s + 1) * (bay - 0.24)) / 2, floor + 0.03, floor + 1.98, s ? -0.012 : -0.0, 0.55); timber(0.5); m.top(a + 0.1, -0.06, a + bay - 0.1, 0.02, floor + 0.022); bar(m, a + 0.1, floor, -0.05, a + bay - 0.1, floor + 0.035, 0.03, 0.005); continue; }
        m.style(L.wood, wood).shade(0.6).front(a + in2, floor, a + bay - in2, floor + 0.55, 0);
        m.front(a + in2, floor + 1.95, a + bay - in2, floor + 2.05, 0);
      } else {
        m.style(L.vboard, wood).shade(0.55, 0.7).front(a, floor, a + bay, floor + 2.05, 0);
        if (near) { timber(0.7); bar(m, a + 0.1, floor + 0.02, 0, a + bay - 0.1, floor + 0.14, 0.035, 0.006); bar(m, a + 0.1, floor + 0.92, 0, a + bay - 0.1, floor + 1.02, 0.03, 0.006); }
      }
    }
    if (lod) {
      m.style(L.wood, wood).shade(0.65);
      for (let i = 0; i <= n; i++) if (m.plain) m.front(-len / 2 + i * bay - 0.12, floor, -len / 2 + i * bay + 0.12, top, 0.13); else m.cylinder(-len / 2 + i * bay, floor, 0.02, 0.13, top, 0.13, 5, false);
      for (const y of [floor + 2.0, top - 0.28]) m.box(-len / 2, y, 0, len / 2, y + 0.16, 0.12, S.back);
      return;
    }
    timber(0.8, 0.7); for (const [y, tall, z] of [[floor + 1.98, 0.17, 0.15], [top - 0.3, 0.18, 0.13], [floor + 2.52, 0.09, 0.05]]) bar(m, -len / 2 - 0.16, y, 0, len / 2 + 0.16, y + tall, z, 0.01, 3);
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + i * bay;
      timber(0.85, 0.7).cylinder(x, floor, 0.02, 0.132, top, 0.128, 18, false);
      m.style(L.paint, 0x6b5a34, 0.55).shade(0.9); drum(m, x, floor + 2.065, [[0.05, 0.15], [0.046, 0.163], [0.02, 0.166], [0.016, 0.176]], 6); // nail cover
      timber(0.7, 0.5); m.push(x, 0, 0.02); bracket(m, top); m.pop();
      if (i < n) bar(m, x + bay / 2 - 0.045, floor + 2.6, 0, x + bay / 2 + 0.045, top - 0.3, 0.05, 0.006);
    }
  };
  m.push(0, 0, 0); face(w, true); m.pop();
  m.push(w / 2, 0, -d / 2, Math.PI / 2); face(d, false); m.pop();
  m.push(-w / 2, 0, -d / 2, -Math.PI / 2); face(d, false); m.pop();
  m.push(0, 0, -d, Math.PI); face(w, false); m.pop();
  m.push(0, top, -d / 2);
  roof(m, lod, { w, d, pitch, over, verge: 0.7, type: 'irimoya', style, tint: roofTint, trim: wood, soffit: wood, rafters: true, gutter: null, bow: 0.42, lift: 0.4, big, thick: 0.16, skirt: d * 0.2, gableTint: 0x7a5a40 });
  m.pop();
  // Steps up to the gallery.
  timber(0.9, 0.65);
  for (let i = 0; i < 4; i++) {
    const y0 = 0.16 + (i * (floor - 0.16)) / 4, y1 = 0.16 + ((i + 1) * (floor - 0.16)) / 4, z = veranda + 0.02 + (3 - i) * 0.27;
    if (!near) { m.box(-1.2, y0 - 0.03, z, 1.2, y1, z + 0.28, S.bottom); continue; }
    soft(m, -1.2, y1 - 0.06, z - 0.02, 1.2, y1, z + 0.3, 0.012, { turn: true }); m.shade(0.45); bar(m, -1.17, y0, z + 0.2, 1.17, y1 - 0.06, z + 0.262, 0.003); timber(0.9, 0.65);
  }
  if (near) for (const s of [-1, 1]) m.extrude([[veranda + 1.16, 0.16], [veranda + 1.16, 0.2], [veranda + 0.02, floor + 0.02], [veranda - 0.02, floor + 0.02], [veranda - 0.02, 0.16]], s * 1.23 - 0.03, s * 1.23 + 0.03);
  if (shrine) {
    rope(m, lod, -1.5, 1.5, floor + 2.35, 0.3, 0.13);
    if (near) { chest(m, floor); bell(m, floor, top); }
    else m.style(L.wood, 0x7a5a3c).shade(0.85).box(-0.62, floor, 0.25, 0.62, floor + 0.55, 0.72); // offering box
    for (const s of [-1, 1]) lantern(m, lod, { x: s * (w / 2 - 0.1), y: floor + 1.35, z: 0.55, r: 0.19, h: 0.5, rect: rects.lanternWhite, glow: 1.1 });
  }
}

// Stone platform: a filled bed inside a border of long dressed blocks.
function platform(m, x0, z0, x1, z1, y = 0.16) {
  m.box(x0 + 0.06, -0.6, z0 + 0.06, x1 - 0.06, y - 0.025, z1 - 0.06, S.bottom); m.style(L.slab, 0xa8a498).shade(0.75).top(x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3, y - 0.02);
  m.style(L.granite, STONE).shade(0.9, 0.65); const row = (a, b) => { const n = Math.max(1, Math.round((b - a) / 1.35)); for (let i = 0; i < n; i++) { m.uo = i * 0.37; soft(m, a + ((b - a) * i) / n + 0.004, -0.6, -0.34, a + ((b - a) * (i + 1)) / n - 0.004, y, 0, 0.014, { skip: S.bottom }); } m.uo = 0; }, { uo } = m;
  for (const [x, z, yaw, half] of [[(x0 + x1) / 2, z1, 0, (x1 - x0) / 2], [(x0 + x1) / 2, z0, Math.PI, (x1 - x0) / 2], [x1, (z0 + z1) / 2, Math.PI / 2, (z1 - z0) / 2 - 0.345], [x0, (z0 + z1) / 2, -Math.PI / 2, (z1 - z0) / 2 - 0.345]]) { m.push(x, 0, z, yaw); row(-half, half); m.pop(); }
  m.uo = uo;
}

// Gallery: boards laid outwards over a beam, posts on their stones, a rail with turned knobs.
function gallery(m, w, d, floor, veranda, bays, timber) {
  const e = w / 2 + veranda, boards = (a, b, deep) => { const n = Math.round((b - a) / 0.2); for (let i = 0; i < n; i++) { m.uo = (i * 0.61) % 5; m.shade(0.82 + 0.12 * ((i * 7) % 5) / 4, 0.6); soft(m, a + ((b - a) * i) / n + 0.003, floor - 0.045, 0, a + ((b - a) * (i + 1)) / n - 0.003, floor - (i % 3) * 0.002, deep, 0.005, { skip: S.back | S.bottom, turn: true }); } }, { uo } = m;
  timber(0.9); boards(-e, e, veranda); for (const s of [-1, 1]) { m.push((s * w) / 2, 0, -d / 2, (s * Math.PI) / 2); boards(-d / 2, d / 2, veranda); m.pop(); }
  m.uo = uo; timber(0.75, 0.55); m.shade(0.4).bottom(-e, -d, e, veranda, floor - 0.046); timber(0.75, 0.55);
  bar(m, -e + 0.06, floor - 0.19, veranda - 0.2, e - 0.06, floor - 0.046, veranda - 0.07, 0.008, 3); for (const s of [-1, 1]) { m.push(s * (e - 0.07), 0, (veranda - d) / 2, (s * Math.PI) / 2); bar(m, -(d + veranda) / 2, floor - 0.19, -0.13, (d + veranda) / 2 - 0.07, floor - 0.046, 0, 0.008, 3); m.pop(); }
  const foot = (x, z) => { timber(0.75, 0.55); soft(m, x - 0.06, 0.2, z - 0.06, x + 0.06, floor - 0.19, z + 0.06, 0.01, { skip: S.top | S.bottom }); m.style(L.granite, STONE).shade(0.85, 0.6); facets(m, [[0.17, 0.14], [0.17, 0.19], [0.15, 0.205], [0.01, 0.207]], 4); };
  const post = (x, z) => { m.push(x, 0, z); foot(0, 0); m.pop(); };
  for (let i = 0; i <= bays * 2; i++) { const x = -e + 0.14 + ((2 * e - 0.28) * i) / (bays * 2); if (Math.abs(x) > 1.2 || i % 2) post(x, veranda - 0.14); }
  const side = Math.round(d / 1.5); for (const s of [-1, 1]) for (let i = 0; i < side; i++) post(s * (e - 0.14), -d + 0.1 + (i * d) / side);
  // Rail.
  const r = e - 0.1, z = veranda - 0.1, rail = (len) => { timber(0.92, 0.7); m.tube([-len / 2 - 0.12, floor + 0.66, 0], [len / 2 + 0.12, floor + 0.66, 0], 0.036, 10); soft(m, -len / 2, floor + 0.38, -0.02, len / 2, floor + 0.445, 0.02, 0.006, { turn: true }); soft(m, -len / 2, floor, -0.045, len / 2, floor + 0.07, 0.045, 0.008, { turn: true }); const n = Math.max(1, Math.round(len / 1.1)); for (let i = 0; i <= n; i++) { const x = -len / 2 + (len * i) / n; soft(m, x - 0.03, floor + 0.06, -0.03, x + 0.03, floor + 0.64, 0.03, 0.006, { skip: S.bottom | S.top }); } };
  const front = r - 1.32; for (const s of [-1, 1]) { m.push(s * (1.32 + front / 2), 0, z); rail(front); m.pop(); m.push(s * r, 0, (z - d) / 2, (s * Math.PI) / 2); rail(d + z); m.pop(); }
  for (const s of [-1, 1]) { timber(0.92, 0.7).cylinder(s * 1.32, floor, z, 0.062, floor + 0.78, 0.06, 14, false); m.style(L.paint, 0x5d5a3e, 0.5).lathe(s * 1.32, z, [[0.064, floor + 0.68], [0.07, floor + 0.69], [0.07, floor + 0.8], [0.052, floor + 0.82], [0.05, floor + 0.835], [0.07, floor + 0.865], [0.072, floor + 0.9], [0.05, floor + 0.94], [0.015, floor + 0.975], [0.004, floor + 0.99]], 14, false); }
}

// Sliding paper screen: stiles, rails, a thin grid, a board panel at the foot.
function shoji(m, x0, x1, y0, y1, z, kick) {
  const s = 0.045, a = x0 + s, b = x1 - s, y = y0 + kick;
  bar(m, x0, y0, z - 0.03, a, y1, z, 0.004); bar(m, b, y0, z - 0.03, x1, y1, z, 0.004);
  for (const [p, q] of [[y0, y0 + 0.07], [y - 0.06, y], [y1 - 0.05, y1]]) bar(m, a, p, z - 0.03, b, q, z, 0.004);
  bar(m, a, y0 + 0.07, z - 0.03, b, y - 0.06, z - 0.018, 0.001); // panel
  const nx = Math.max(2, Math.round((b - a) / 0.21)), ny = 5;
  for (let i = 1; i < nx; i++) { const x = a + ((b - a) * i) / nx; bar(m, x - 0.007, y, z - 0.03, x + 0.007, y1 - 0.05, z - 0.008, 0.002); }
  for (let j = 1; j < ny; j++) { const q = y + ((y1 - 0.05 - y) * j) / ny; bar(m, a, q - 0.007, z - 0.03, b, q + 0.007, z - 0.01, 0.002); }
}

// Bracket under the eaves: bearing block, an arm with rounded ends, three small blocks.
function bracket(m, top) {
  const y = top - 0.3, arm = [[-0.38, y + 0.27], [-0.38, y + 0.21], [-0.34, y + 0.17], [-0.26, y + 0.14], [0.26, y + 0.14], [0.34, y + 0.17], [0.38, y + 0.21], [0.38, y + 0.27]];
  m.extrude([[0, y + 0.02], [0.14, y + 0.02], [0.17, y + 0.08], [0.17, y + 0.14], [0, y + 0.14]], -0.16, 0.16);
  for (const [yaw, z] of [[Math.PI / 2, 0.08], [0, 0]]) { m.push(0, 0, z, yaw); m.extrude(yaw ? arm : arm.map(([p, q]) => [p + 0.05, q]), -0.045, 0.045); m.pop(); }
  for (const [x, z] of [[-0.31, 0.08], [0.31, 0.08], [0, 0.37]]) m.box(x - 0.065, y + 0.27, z - 0.065, x + 0.065, y + 0.34, z + 0.065, S.back);
}

// Offering box: framed panels, iron corners, slats across the open top.
function chest(m, floor) {
  const x = 0.62, z0 = 0.25, z1 = 0.72, y1 = floor + 0.55, own = (ao = 0.9) => m.style(L.wood, 0x7a5a3c, 0.08).shade(ao, ao * 0.75);
  own(0.7); m.box(-x + 0.03, floor + 0.04, z0 + 0.03, x - 0.03, y1 - 0.02, z1 - 0.03, S.bottom | S.top | S.back); m.style(L.paint, 0x14110e).shade(0.3).top(-x + 0.03, z0 + 0.03, x - 0.03, z1 - 0.03, y1 - 0.1);
  own(); for (const sx of [-1, 1]) for (const z of [z0, z1 - 0.06]) soft(m, sx > 0 ? x - 0.06 : -x, floor, z, sx > 0 ? x : -x + 0.06, y1 - 0.05, z + 0.06, 0.006, { skip: S.bottom | S.top });
  for (const [a, b] of [[floor + 0.02, floor + 0.09], [y1 - 0.06, y1]]) { bar(m, -x, a, z1 - 0.04, x, b, z1 + 0.006, 0.006, 3); for (const s of [-1, 1]) { m.push(s * x, 0, (z0 + z1) / 2, (s * Math.PI) / 2); bar(m, -(z1 - z0) / 2, a, -0.04, (z1 - z0) / 2, b, 0.006, 0.006, 3); m.pop(); } }
  for (let i = 0; i < 7; i++) { const z = z0 + 0.045 + i * 0.058; m.extrude([[z, y1 - 0.03], [z + 0.032, y1 - 0.03], [z + 0.032, y1 - 0.012], [z + 0.016, y1 - 0.002], [z, y1 - 0.012]], -x + 0.03, x - 0.03, { caps: false }); }
  m.style(L.paint, 0x2a2622, 0.4).shade(0.9); for (const s of [-1, 1]) for (const y of [floor + 0.02, y1 - 0.09]) { const a = s > 0 ? x - 0.11 : -x - 0.004; bar(m, a, y, z1, a + 0.114, y + 0.09, z1 + 0.012, 0.003, 3); }
  m.style(L.paint, 0xb08d3e, 0.75).shade(0.95); drum(m, 0, floor + 0.3, [[0.085, z1 - 0.03], [0.085, z1 - 0.016], [0.07, z1 - 0.012], [0.062, z1 - 0.02], [0.03, z1 - 0.016], [0.02, z1 - 0.01]], 20);
}

// Bell over the box with its thick red and white rope.
function bell(m, floor, top) {
  const y0 = floor + 0.72, y1 = top - 0.42, z = 0.42, r = 0.034, n = 60, sides = 9; let before = -1;
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = y0 + (y1 - y0) * t, first = m.count;
    for (let j = 0; j <= sides; j++) { const a = (j / sides) * Math.PI * 2, w = Math.cos((3 * (a - t * 34)) / 2) ** 2, k = r * (0.72 + 0.32 * w), red = Math.cos(a - t * 34) > -0.5; m.style(L.fabric, red ? 0xb8342a : 0xeee6d6).shade(0.55 + 0.42 * w); m.vertex(Math.cos(a) * k, y, z - Math.sin(a) * k, Math.cos(a), 0.3 * Math.sin(3 * a), -Math.sin(a), a * r, y); }
    if (before >= 0) for (let j = 0; j < sides; j++) m.quad(before + j, before + j + 1, first + j + 1, first + j);
    before = first;
  }
  m.style(L.fabric, 0xb8342a).shade(0.9, 0.7).lathe(0, z, [[0.052, y0 - 0.16], [0.034, y0 - 0.03], [0.04, y0 - 0.01], [0.03, y0 + 0.02]], 12, false);
  m.style(L.paint, 0xb08d3e, 0.8).shade(0.95, 0.6).ball(0, top - 0.35, z, 0.125, 0.125, 0.125, 18, 12); m.lathe(0, z, [[0.126, top - 0.365], [0.135, top - 0.36], [0.135, top - 0.34], [0.126, top - 0.335]], 18, false); m.style(L.paint, 0x14110e).shade(0.3); m.box(-0.012, top - 0.482, z - 0.09, 0.012, top - 0.43, z + 0.09); m.style(L.paint, 0x8a6d30, 0.7).shade(0.8).tube([0, top - 0.24, z], [0, top - 0.02, z], 0.012, 7);
}

export function hallProxy(p, { w = 6, d = 5, floor = 0.75, h = 3.0, over = 1.5, pitch = 0.62 }) {
  p.box(-w / 2 + 0.1, -0.3, -d + 0.1, w / 2 - 0.1, floor + h, -0.12, S.bottom);
  p.push(0, floor + h, -d / 2); roofProxy(p, { w, d, pitch: pitch * 0.8, over, verge: 0.7, type: 'hip' }); p.pop();
}

// Two-legged temple gate with a tiled roof.
export function templeGate(m, lod, { w = 3.4, h = 3.3 } = {}) {
  const wood = 0x5f4531, near = !lod, half = w / 2, timber = (ao = 0.88, low = ao * 0.86) => m.style(L.wood, wood, 0.05).shade(ao, low);
  const block = (...a) => { if (near) soft(m, ...a, 0.012, { turn: true }); else m.box(...a); }, up = (...a) => { if (near) soft(m, ...a, 0.014, { skip: S.top | S.bottom }); else m.box(...a); };
  m.age = 0.6;
  m.style(L.granite, STONE).shade(0.8);
  if (near) platform(m, -half - 0.6, -1.2, half + 0.6, 1.2, 0.12); else m.box(-half - 0.6, -0.3, -1.2, half + 0.6, 0.12, 1.2, S.bottom);
  for (const s of [-1, 1]) {
    timber(); up(s * half - 0.16, 0.12, -0.16, s * half + 0.16, h, 0.16);
    for (const z of [-0.95, 0.95]) up(s * half - 0.1, 0.12, z - 0.1, s * half + 0.1, h - 0.4, z + 0.1);
    block(s * half - 0.06, h - 0.9, -1.05, s * half + 0.06, h - 0.72, 1.05);
    if (near) {
      block(s * half - 0.05, 0.62, -1.02, s * half + 0.05, 0.76, 1.02);
      m.style(L.granite, STONE).shade(0.9, 0.7); for (const [z, r, y] of [[0, 0.33, 0.25], [-0.95, 0.23, 0.22], [0.95, 0.23, 0.22]]) { m.push(s * half, 0, z); facets(m, [[r, 0.1], [r, y - 0.03], [r * 0.9, y], [0.02, y + 0.002]], 4); m.pop(); }
      m.style(L.paint, 0x35302a, 0.35).shade(0.9); m.push(s * half, 0, 0); loft(m, 0, 0, [[0.25, 0.172, 0.172, 0.016], [0.52, 0.172, 0.172, 0.016]], { cap: false }); m.pop(); // iron shoe
      leafOf(m, s * (half - 0.2), 0.2, h - 0.75, -1.35, -0.18, timber);
    } else { m.style(L.vboard, wood).shade(0.7); m.box(s * (half - 0.2) - 0.03, 0.2, -1.35, s * (half - 0.2) + 0.03, h - 0.75, -0.18); } // doors folded back
  }
  timber(); block(-half - 0.7, h - 0.62, -0.12, half + 0.7, h - 0.32, 0.12);
  if (near) {
    // Plate beams on the posts, a ceiling of boards between them, brackets where they cross.
    for (const z of [-1.0, 0, 1.0]) block(-half - 0.35, h - 0.1, z - 0.1, half + 0.35, h + 0.06, z + 0.1); for (const x of [-half, half]) block(x - 0.09, h - 0.22, -1.25, x + 0.09, h - 0.08, 1.25);
    m.style(L.vboard, wood).shade(0.45).bottom(-half - 0.3, -1.0, half + 0.3, 1.0, h + 0.0); timber(0.8);
    for (const z of [0.12, -0.12]) for (const x of [-half - 0.42, half + 0.42]) { m.push(x, h - 0.47, z, z > 0 ? 0 : Math.PI); m.style(L.paint, 0x6b5a34, 0.5).shade(0.9); drum(m, 0, 0, [[0.07, 0], [0.065, 0.016], [0.03, 0.02], [0.02, 0.034]], 6); m.pop(); }
    // Name board, framed and leaning out over the way in.
    m.push(0, h - 0.6, 0.2).pitch(0.14); m.style(L.wood, 0x2f2118, 0.1).shade(0.9); soft(m, -0.68, 0, -0.05, 0.68, 0.62, 0.0, 0.006, { turn: true });
    for (const [y0, y1] of [[-0.03, 0.045], [0.575, 0.65]]) bar(m, -0.74, y0, -0.05, 0.74, y1, 0.035, 0.01, 3); for (const x of [-0.72, 0.65]) bar(m, x, 0.04, -0.05, x + 0.07, 0.58, 0.028, 0.008); m.picture(rects.templeName, -0.645, 0.048, 0.645, 0.572, 0.004); m.pop();
  } else { m.box(-half - 0.35, h - 0.12, -1.1, half + 0.35, h + 0.06, 1.1); m.picture(rects.templeName, -0.62, h - 0.56, 0.62, h - 0.03, 0.2); m.style(L.wood, 0x2f2118).box(-0.68, h - 0.61, 0.1, 0.68, h + 0.02, 0.19, S.front); }
  m.push(0, h + 0.06, 0);
  roof(m, lod, { w: w + 0.5, d: 2.2, pitch: 0.6, over: 0.8, verge: 0.7, type: 'gable', style: 'kawara', tint: 0x565c62, trim: wood, soffit: wood, bow: 0.3, lift: 0.18, big: 1.5, thick: 0.12, gutter: null, rafters: true });
  m.pop();
}

// Gate leaf standing open along z: boards in a frame, iron bands with studs.
function leafOf(m, x, y0, y1, z0, z1, timber) {
  const half = (z1 - z0) / 2;
  for (const f of [-1, 1]) {
    m.push(x, 0, (z0 + z1) / 2, (f * Math.PI) / 2); m.style(L.vboard, 0x5f4531).shade(0.75, 0.6).front(-half, y0, half, y1, 0.022); timber(0.85, 0.7);
    bar(m, -half, y0, 0, -half + 0.1, y1, 0.04, 0.007, 2); bar(m, half - 0.1, y0, 0, half, y1, 0.04, 0.007, 2); for (const y of [y0, (y0 + y1) / 2 - 0.05, y1 - 0.1]) bar(m, -half + 0.1, y, 0, half - 0.1, y + 0.1, 0.036, 0.006);
    m.style(L.paint, 0x2c2824, 0.4).shade(0.9); for (const y of [y0 + 0.32, y1 - 0.38]) { bar(m, -half, y, 0.03, half, y + 0.06, 0.046, 0.003, 3); for (let i = 0; i < 6; i++) drum(m, -half + 0.08 + (i * (2 * half - 0.16)) / 5, y + 0.03, [[0.02, 0.045], [0.016, 0.056], [0.006, 0.061]], 8); }
    m.pop();
  }
}

export function grave(m, lod, k = 1) {
  m.age = 0.7;
  if (lod > 1) { m.style(L.concrete, 0x9b9a96).shade(0.95, 0.7); m.box(-0.36 * k, -0.2, -0.36 * k, 0.36 * k, 0.45 * k, 0.36 * k, S.bottom | S.back); m.box(-0.16 * k, 0.45 * k, -0.16 * k, 0.16 * k, 1.35 * k, 0.16 * k, S.bottom | S.back); return; }
  m.style(L.granite, 0x9b9a96, 0.25).shade(0.95, 0.75);
  if (lod) { m.box(-0.45 * k, -0.2, -0.45 * k, 0.45 * k, 0.22 * k, 0.45 * k, S.bottom); m.box(-0.32 * k, 0.22 * k, -0.32 * k, 0.32 * k, 0.5 * k, 0.32 * k, S.bottom); m.box(-0.16 * k, 0.5 * k, -0.16 * k, 0.16 * k, 1.35 * k, 0.16 * k, S.bottom); return; }
  m.push(); m.scale(k);
  soft(m, -0.45, -0.2, -0.45, 0.45, 0.22, 0.45, 0.012, { skip: S.bottom }); soft(m, -0.32, 0.22, -0.34, 0.32, 0.44, 0.3, 0.01, { skip: S.bottom });
  m.style(L.granite, 0x8d8d8b, 0.4).shade(0.95, 0.75); loft(m, 0, -0.02, [[0.44, 0.235, 0.235, 0.01], [0.5, 0.235, 0.235, 0.01], [0.535, 0.2, 0.2, 0.01], [0.56, 0.195, 0.195, 0.01]]); loft(m, 0, -0.02, [[0.56, 0.158, 0.158, 0.008], [1.33, 0.155, 0.155, 0.008], [1.375, 0.12, 0.12, 0.01], [1.39, 0.05, 0.05, 0.01]]);
  // The carved name: a narrow sunk panel, too worn to read; incense stand, vases with green.
  m.style(L.granite, 0x5e5e5c).shade(0.7).front(-0.045, 0.72, 0.045, 1.2, 0.1385); m.style(L.granite, 0x9b9a96, 0.3).shade(0.9, 0.7); soft(m, -0.1, 0.22, 0.31, 0.1, 0.34, 0.42, 0.008, { skip: S.bottom }); m.style(L.paint, 0x2a2622).shade(0.4).front(-0.07, 0.25, 0.07, 0.315, 0.4215);
  for (const s of [-1, 1]) { m.style(L.paint, 0xa9aeb0, 0.75).shade(0.9, 0.7).lathe(s * 0.22, 0.38, [[0.035, 0.22], [0.038, 0.24], [0.034, 0.4], [0.042, 0.42]], 12); const g = leavesOf(m); if (g) { g.style(0, 0x4d6b34); g.tuft(SPRAY.stem, s * 0.22, 0.4, 0.38, 0.22, 0.36, 3, s); g.style(0, s > 0 ? 0xf1ead0 : 0xe0b83a); g.tuft(SPRAY.flower, s * 0.22, 0.55, 0.4, 0.13, 0.13, 2, s * 2); } }
  m.pop();
}

// Basin under a small roof, for rinsing hands.
export function basin(m, lod) {
  const wood = 0x6d4c35, near = !lod;
  m.age = 0.6;
  m.style(L.granite, STONE).shade(0.9, 0.7);
  if (near) { hollow(m); } else { m.box(-0.75, -0.2, -0.45, 0.75, 0.6, 0.45, S.bottom); m.box(-0.75, 0.6, -0.45, 0.75, 0.72, -0.35, S.bottom); m.box(-0.75, 0.6, 0.35, 0.75, 0.72, 0.45, S.bottom); m.style(L.paint, 0x27363a, 0.95).top(-0.68, -0.35, 0.68, 0.35, 0.66); }
  for (const x of [-1.05, 1.05]) for (const z of [-0.75, 0.75]) {
    m.style(L.wood, wood).shade(0.85);
    if (!near) { m.box(x - 0.06, -0.2, z - 0.06, x + 0.06, 2.2, z + 0.06, S.top | S.bottom); continue; }
    soft(m, x - 0.06, 0.1, z - 0.06, x + 0.06, 2.12, z + 0.06, 0.01, { skip: S.top | S.bottom }); m.style(L.granite, STONE).shade(0.9, 0.6); m.push(x, 0, z); facets(m, [[0.18, -0.2], [0.18, 0.08], [0.15, 0.11], [0.01, 0.112]], 4); m.pop();
  }
  m.style(L.wood, wood).shade(0.85, 0.7);
  if (near) { for (const z of [-0.75, 0.75]) soft(m, -1.22, 2.1, z - 0.06, 1.22, 2.24, z + 0.06, 0.01, { turn: true }); for (const x of [-1.05, 0, 1.05]) soft(m, x - 0.05, 2.0, -0.95, x + 0.05, 2.12, 0.95, 0.01, { turn: true }); m.style(L.vboard, wood).shade(0.4).bottom(-1.2, -0.85, 1.2, 0.85, 2.235); } else m.box(-1.2, 2.1, -0.85, 1.2, 2.24, 0.85);
  m.push(0, 2.24, 0); roof(m, lod, { w: 2.3, d: 1.7, pitch: 0.55, over: 0.4, verge: 0.3, type: 'gable', style: 'seam', tint: 0x5f7f70, trim: wood, soffit: wood, gutter: null, rafters: false }); m.pop();
}

// Hewn trough full to the brim, a bamboo spout, ladles lying across on their rest.
function hollow(m) {
  loft(m, 0, 0, [[-0.2, 0.72, 0.42, 0.05], [0.3, 0.76, 0.46, 0.05], [0.68, 0.76, 0.46, 0.05], [0.72, 0.74, 0.44, 0.05]], { cap: false }); loft(m, 0, 0, [[0.72, 0.74, 0.44, 0.05], [0.7205, 0.64, 0.34, 0.05]], { cap: false }); m.shade(0.5);
  for (const [yaw, x, half] of [[0, -0.34, 0.64], [Math.PI, -0.34, 0.64], [Math.PI / 2, -0.64, 0.34], [-Math.PI / 2, -0.64, 0.34]]) { m.push(0, 0, 0, yaw); m.front(-half, 0.6, half, 0.72, x); m.pop(); }
  m.style(L.paint, 0x27363a, 0.95).shade(1).top(-0.65, -0.35, 0.65, 0.35, 0.675);
  const cane = (a, b, r) => { m.style(L.paint, 0xb29a58, 0.35).shade(0.95).tube(a, b, r, 10); }; cane([-0.98, 0.98, -0.3], [-0.42, 0.9, -0.1], 0.024); cane([-0.95, -0.2, -0.29], [-0.95, 1.06, -0.29], 0.032); m.disc(-0.95, 1.06, -0.29, 0.032, 10); for (const y of [0.25, 0.62, 0.98]) m.lathe(-0.95, -0.29, [[0.032, y], [0.036, y + 0.006], [0.032, y + 0.014]], 10, false); m.style(L.paint, 0xbfd3d6, 0.95).tube([-0.42, 0.89, -0.1], [-0.36, 0.675, -0.08], 0.007, 6);
  for (const z of [-0.12, 0.12]) cane([-0.1 + z, 0.745, -0.5], [-0.1 + z, 0.745, 0.5], 0.013); for (const x of [0.02, 0.2, 0.38]) { m.push(x, 0.762, 0); m.style(L.wood, 0xc9ad7c).shade(0.95).tube([0, 0.0, -0.36], [0, 0.0, 0.3], 0.007, 7); m.lathe(0, 0.33, [[0.03, -0.05], [0.036, -0.045], [0.037, 0.02], [0.031, 0.022], [0.029, -0.03]], 12, false); m.pop(); }
}
