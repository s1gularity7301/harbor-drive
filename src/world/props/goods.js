// What the shops sell, for the nearest level: bottles, tins, packets, books, fish on ice,
// fruit in its crates, and the window beds dressed with them. Facing +z.
import { rng } from '../../core/math.js';
import { L, S } from '../town/mesher.js';
import { rects } from '../town/signs.js';
import { pot } from './clutter.js';
import { bar, drum, half, soft, strip } from './shapes.js';

const PACK = [0xb3261e, 0xc8452a, 0xd99a1c, 0xe8c33a, 0xefe9da, 0xf4f1e8, 0x2f6b3a, 0x6f9a3c, 0x24507f, 0x7fa7c4, 0x6a3a22, 0x94653a, 0x1f2022, 0xc9b48c, 0xa8372f];
const PALE = [0xf2efe4, 0xf7e6b0, 0xe6eef2, 0xf3d9cf];

export function bottle(m, x, y, z, r, h, tint, { label = 0xefe8d4, cap = 0xb9a24a, glow = 0, sides = 9 } = {}) {
  m.style(L.paint, tint, 0.82, glow).shade(0.85, 0.6).lathe(x, z, [[r * 0.93, y], [r, y + 0.012], [r, y + h * 0.58], [r * 0.82, y + h * 0.68], [r * 0.36, y + h * 0.8], [r * 0.33, y + h * 0.93]], sides, false);
  m.style(L.paint, cap, 0.5, glow).lathe(x, z, [[r * 0.4, y + h * 0.92], [r * 0.4, y + h * 0.99], [r * 0.32, y + h]], sides);
  m.style(L.paint, label, 0.15, glow).shade(0.9, 0.75); half(m, x, z, [[r + 0.0012, y + h * 0.14], [r + 0.0012, y + h * 0.5]], 5);
}

export function tin(m, x, y, z, r, h, tint, glow = 0) {
  m.style(L.paint, tint, 0.55, glow).shade(0.9, 0.65).lathe(x, z, [[r, y], [r, y + h * 0.95], [r * 0.95, y + h]], 10); m.style(L.paint, 0xf1eee2, 0.3, glow); half(m, x, z, [[r + 0.001, y + h * 0.3], [r + 0.001, y + h * 0.7]], 5);
}

// Carton with a paler panel and a band of colour, turned a little out of line.
export function carton(m, x, y, z, w, h, d, tint, r, glow = 0) {
  m.push(x, y, z, r.range(-0.07, 0.07)); m.style(L.paint, tint, 0.25, glow).shade(0.92, 0.7).box(-w / 2, 0, -d / 2, w / 2, h, d / 2, S.back | S.bottom);
  m.style(L.paint, r.pick(PALE), 0.2, glow).front(-w * 0.38, h * 0.42, w * 0.38, h * 0.84, d / 2 + 0.0015); m.style(L.paint, r.pick(PACK), 0.2, glow).front(-w * 0.28, h * 0.56, w * 0.28, h * 0.68, d / 2 + 0.003);
  m.pop();
}

// Books side by side between x0 and x1, a few leaning.
function books(m, x0, x1, y, z, r, glow) {
  for (let x = x0; x < x1 - 0.03;) { const w = r.range(0.014, 0.04), h = r.range(0.17, 0.25), d = r.range(0.12, 0.17); m.style(L.paint, r.pick(PACK), 0.2, glow).shade(0.9, 0.65).box(x, y, z - d, x + w - 0.0015, y + h, z, S.back | S.bottom); m.style(L.paint, r.pick(PALE), 0.1, glow).front(x + w * 0.2, y + h * 0.35, x + w * 0.75, y + h * 0.82, z + 0.001); x += w; }
}

const step = (m, x0, x1, y, z0, z1, tint, glow) => { m.style(L.wood, tint, 0.2, glow).shade(0.85, 0.6); strip(m, [[z1, y - 0.12], [z1, y], [z0, y]], x0, x1, { r: 0.004 }); };

// Shirt on a hanger in its clear cover, hung from a rail along x: seen a little from the side.
function hung(m, x, y, z, tint, r, glow) {
  m.push(x, y, z, r.range(0.5, 0.9));
  m.style(L.paint, 0xb9bdbf, 0.7, glow).path([[0, 0.02, 0], [0, -0.05, 0], [0.2, -0.13, 0], [-0.2, -0.13, 0], [0, -0.05, 0]], 0.004, 4);
  m.style(L.fabric, tint, 0.12, glow); const n = 6, long = r.range(0.62, 0.95), first = m.count;
  for (let i = 0; i <= n; i++) { const q = -0.22 + (0.44 * i) / n, e = Math.abs(q), top = -0.07 - e * 0.32, d = 0.02 * Math.sin(i * 2.2 + x * 9), t = 0.45 * Math.cos(i * 2.2 + x * 9); m.shade(0.95, 0.75); m.vertex(q, top, 0.012, -t * 0.4, 0.2, 1, q, top); m.vertex(q * 1.08, -long, 0.012 + d, -t, 0, 1, q, -long, m.low); }
  for (let i = 0; i < n; i++) { const s = first + i * 2; m.quad(s, s + 1, s + 3, s + 2); m.quad(s, s + 2, s + 3, s + 1); }
  m.style(L.paint, 0xf4f1e6, 0.3, glow).triangle([-0.05, -0.08, 0.02], [0, -0.17, 0.026], [0.05, -0.08, 0.02]);
  m.pop();
}

const THEMES = {
  tackle(m, x0, x1, y, z0, z1, r, g) {
    step(m, x0, x1, y + 0.14, z0, z0 + 0.22, 0xa88a60, g);
    for (let x = x0 + 0.08; x < x1 - 0.06; x += r.range(0.13, 0.2)) { // rods leaning on the back rail
      const lean = r.range(-0.05, 0.09), tall = r.range(1.35, 1.75), z = z0 + 0.12;
      m.style(L.paint, 0x2a2320, 0.3, g).shade(0.9).tube([x, y + 0.14, z], [x + lean * 0.22, y + 0.5, z - 0.02], 0.013, 6, 0.011); m.style(L.paint, r.pick([0x1f2a44, 0x7a1e18, 0x23432f, 0x1c1c1e, 0xc9b48c]), 0.7, g).tube([x + lean * 0.22, y + 0.5, z - 0.02], [x + lean, y + tall, z - 0.09], 0.007, 5, 0.0025);
      m.style(L.paint, r.pick([0xb9bdbf, 0x2b2d30, 0xb5922f]), 0.75, g); drum(m, x + lean * 0.24, y + 0.53, [[0.028, z], [0.028, z + 0.008], [0.018, z + 0.012], [0.018, z + 0.034], [0.027, z + 0.038], [0.022, z + 0.044]], 10);
    }
    for (let x = x0 + 0.12; x < x1 - 0.1;) { const k = r(); if (k < 0.4) { const n = r.int(2, 4); for (let i = 0; i < n; i++) carton(m, x + 0.02, y + i * 0.055, z1 - 0.12, 0.2, 0.052, 0.13, r.pick(PACK), r, g); x += 0.27; } else if (k < 0.75) { for (let i = 0; i < 5; i++) { m.style(L.paint, r.pick([0xd8402e, 0xe8c33a, 0xf0efe8]), 0.7, g).shade(0.9).ball(x + (i % 3) * 0.06, y + 0.035 + (i > 2 ? 0.05 : 0), z1 - 0.1 - (i % 2) * 0.05, 0.032, 0.036, 0.032, 8, 6); } x += 0.24; } else { soft(m.style(L.paint, 0xe9ecec, 0.4, g).shade(0.9, 0.7), x, y, z1 - 0.24, x + 0.3, y + 0.17, z1 - 0.05, 0.02, { skip: S.bottom }); soft(m.style(L.paint, 0x2766a3, 0.4, g), x - 0.008, y + 0.17, z1 - 0.248, x + 0.308, y + 0.215, z1 - 0.042, 0.015); x += 0.38; } }
  },
  sake(m, x0, x1, y, z0, z1, r, g) {
    step(m, x0, x1, y + 0.16, z0, z0 + 0.24, 0x8a6a44, g);
    for (let x = x0 + 0.07; x < x1 - 0.05; x += 0.118) bottle(m, x, y + 0.16, z0 + 0.12 + r.range(-0.01, 0.01), 0.05, 0.4, r.pick([0x1d3a26, 0x3a2414, 0x20452e, 0x26344f, 0x4a2f18]), { label: r.pick([0xf1ead6, 0xe9d9a8, 0xf4f1e8, 0xb5281e]), cap: r.pick([0xb9a24a, 0xd9d6ca, 0x8a1c18]), glow: g });
    for (let x = x0 + 0.1; x < x1 - 0.08;) { if (r.chance(0.5)) { carton(m, x + 0.05, y, z1 - 0.12, 0.12, r.range(0.24, 0.34), 0.1, r.pick([0xe9dfc4, 0x7d1e1a, 0x23395d, 0xc9b48c]), r, g); x += 0.17; } else { bottle(m, x + 0.03, y, z1 - 0.1, 0.034, 0.26, r.pick([0x7fa7c4, 0x3a2414, 0x24452f, 0xcfd9d4]), { glow: g }); x += 0.1; } }
  },
  books(m, x0, x1, y, z0, z1, r, g) {
    step(m, x0, x1, y + 0.2, z0, z0 + 0.22, 0x7a5a3c, g);
    for (let x = x0 + 0.02; x < x1 - 0.25;) { const w = Math.min(r.range(0.3, 0.6), x1 - x - 0.02); books(m, x, x + w, y + 0.2, z0 + 0.2, r, g); x += w + 0.06; }
    for (let x = x0 + 0.11; x < x1 - 0.08; x += 0.2) { // covers face out on little stands
      const h = r.range(0.2, 0.26), tint = r.pick(PACK); m.push(x, y, z1 - 0.14, r.range(-0.1, 0.1)).pitch(-0.24);
      m.style(L.paint, tint, 0.35, g).shade(0.95, 0.8).box(-0.075, 0, -0.018, 0.075, h, 0, S.bottom); m.style(L.paint, r.pick(PALE), 0.3, g).front(-0.06, h * 0.68, 0.06, h * 0.9, 0.0015); m.style(L.paint, r.pick(PACK), 0.3, g).plate(0, h * 0.35, 0.0015, 0.04, 14); m.pop();
    }
  },
  medicine(m, x0, x1, y, z0, z1, r, g) {
    for (const [k, z] of [[2, z0 + 0.12], [1, z0 + 0.3]]) step(m, x0, x1, y + k * 0.13, z - 0.1, z + 0.08, 0xd9d6cb, g);
    for (const [k, z] of [[2, z0 + 0.12], [1, z0 + 0.3], [0, z1 - 0.08]]) for (let x = x0 + 0.05; x < x1 - 0.05;) { const w = r.range(0.07, 0.15), n = r.int(1, 3), h = r.range(0.05, 0.13), t = r.pick([0xf4f1e8, 0x1b7a4c, 0xd8402e, 0x24507f, 0xe8c33a, 0x7fa7c4]); for (let i = 0; i < n && h * n < 0.3; i++) carton(m, x + w / 2, y + k * 0.13 + i * h, z, w, h - 0.002, 0.07, t, r, g); x += w + 0.02; }
  },
  tools(m, x0, x1, y, z0, z1, r, g) {
    m.style(L.wood, 0xb89a70, 0.1, g).shade(0.75).front(x0, y + 0.05, x1, y + 1.35, z0 + 0.02);
    for (let x = x0 + 0.12; x < x1 - 0.1; x += r.range(0.17, 0.26)) { // hung on the board
      const top = y + r.range(0.95, 1.25), k = r(), z = z0 + 0.05;
      if (k < 0.35) { m.style(L.wood, 0x9a7444, 0.2, g).shade(0.9).tube([x, top, z], [x, top - 0.34, z], 0.013, 6); soft(m.style(L.paint, 0x54585c, 0.7, g), x - 0.06, top - 0.02, z - 0.016, x + 0.06, top + 0.025, z + 0.016, 0.004); } else if (k < 0.6) { m.style(L.paint, 0xa9aeb0, 0.8, g).shade(0.95).face([x - 0.05, top - 0.44, z], [x + 0.02, top - 0.44, z], [x + 0.05, top - 0.08, z], [x - 0.05, top - 0.08, z]); soft(m.style(L.wood, 0x7a4f2c, 0.3, g), x - 0.05, top - 0.09, z - 0.01, x + 0.05, top + 0.03, z + 0.012, 0.008); } else { m.style(L.fabric, r.pick([0xd9c28a, 0x3f78b0, 0xc8452a]), 0, g).shade(0.9); for (const q of [0, 0.014, 0.028]) m.ring(x, top - 0.12, z + q, 0.085 - q, 0.011, 16, 5); }
    }
    for (let x = x0 + 0.1; x < x1 - 0.1;) { const k = r(); if (k < 0.5) { for (let i = 0; i < r.int(1, 3); i++) tin(m, x + 0.04, y + i * 0.125, z1 - 0.13, 0.055, 0.12, r.pick(PACK), g); x += 0.14; } else if (k < 0.75) { m.style(L.paint, 0xaeb4b5, 0.75, g).shade(0.95, 0.7).lathe(x + 0.1, z1 - 0.15, [[0.075, y], [0.1, y + 0.19], [0.106, y + 0.2]], 14, false); m.shade(0.3).disc(x + 0.1, y + 0.16, z1 - 0.15, 0.094, 14); x += 0.25; } else { carton(m, x + 0.09, y, z1 - 0.12, 0.17, 0.09, 0.12, r.pick(PACK), r, g); x += 0.22; } }
  },
  cafe(m, x0, x1, y, z0, z1, r, g, h) {
    // Lace on a brass rod across the lower half, coffee things on the ledge before it.
    const top = y + Math.min(0.98, h * 0.55), n = Math.round((x1 - x0) / 0.035), z = z0 + 0.1;
    m.style(L.paint, 0xb5923f, 0.75, g).shade(1).tube([x0 - 0.04, top, z], [x1 + 0.04, top, z], 0.009, 8);
    m.style(L.fabric, 0xe9e0cc, 0, g * 1.6).shade(0.85, 0.7); const s = m.count;
    for (let i = 0; i <= n; i++) { const q = x0 + ((x1 - x0) * i) / n, a = i * 1.7 + 0.5 * Math.sin(i * 0.6), d = 0.02 * Math.sin(a), t = -Math.cos(a) * 0.95; m.vertex(q, top + 0.012, z + d * 0.4, t * 0.5, 0, 1, q, top); m.vertex(q, y + 0.12, z + d, t, 0, 1, q, y, m.low); }
    for (let i = 0; i < n; i++) m.quad(s + i * 2, s + i * 2 + 1, s + i * 2 + 3, s + i * 2 + 2);
    for (let x = x0 + 0.14; x < x1 - 0.1;) {
      const k = r(), c = z1 - 0.16;
      if (k < 0.3) { // siphon on its stand
        m.style(L.paint, 0x2a2320, 0.4, g).shade(0.95, 0.7).lathe(x, c, [[0.06, y], [0.06, y + 0.014], [0.012, y + 0.02]], 12); m.tube([x + 0.055, y, c], [x + 0.055, y + 0.27, c], 0.007, 6); m.tube([x + 0.055, y + 0.19, c], [x + 0.012, y + 0.19, c], 0.006, 6);
        m.style(L.paint, 0x4a2a16, 0.92, g).lathe(x, c, [[0.004, y + 0.06], [0.04, y + 0.075], [0.052, y + 0.11], [0.036, y + 0.15], [0.014, y + 0.18]], 12); m.style(L.paint, 0xcfd8d6, 0.92, g).lathe(x, c, [[0.014, y + 0.19], [0.04, y + 0.21], [0.043, y + 0.31]], 12, false); x += 0.2;
      } else if (k < 0.65) { // cup and saucer
        for (let i = 0; i < 2; i++) { const q = x + i * 0.14; m.style(L.paint, r.pick([0xf1ede2, 0x24507f, 0x7a3a2a]), 0.75, g).shade(0.95, 0.7).lathe(q, c + 0.04 * i, [[0.03, y], [0.062, y + 0.01], [0.064, y + 0.013], [0.028, y + 0.012], [0.03, y + 0.02], [0.042, y + 0.062]], 14, false); m.ring(q + 0.05, y + 0.04, c + 0.04 * i, 0.014, 0.003, 10, 4); m.style(L.paint, 0x2a1610, 0.6, g).disc(q, y + 0.052, c + 0.04 * i, 0.038, 14); } x += 0.32;
      } else { m.style(L.paint, 0x54301a, 0.4, g).shade(0.9, 0.7).lathe(x, c, [[0.055, y], [0.057, y + 0.13]], 12, false); m.style(L.paint, 0xb5923f, 0.7, g).lathe(x, c, [[0.06, y + 0.13], [0.06, y + 0.15], [0.02, y + 0.165]], 12); x += 0.17; }
    }
  },
  barber(m, x0, x1, y, z0, z1, r, g) {
    step(m, x0, x1, y + 0.12, z0, z0 + 0.2, 0xe6e4da, g);
    for (let x = x0 + 0.06; x < x1 - 0.05; x += 0.085) bottle(m, x, y + 0.12, z0 + 0.1, 0.03, r.range(0.17, 0.25), r.pick([0x2f7a47, 0x24507f, 0xb5922f, 0x7fa7c4, 0xd9d6ca]), { glow: g, sides: 8 });
    pot(m, 0, (x0 + x1) / 2 + r.range(-0.3, 0.3), z1 - 0.2, y, r, 0.7);
    for (const q of [x0 + 0.24, x1 - 0.24]) frame(m, q, y, z1 - 0.16, r, g);
    for (let i = 0; i < 4; i++) { m.style(L.fabric, r.pick([0xf4f1e8, 0x9db7cf, 0xe6cfc6]), 0, g).shade(0.95, 0.7); soft(m, (x0 + x1) / 2 + 0.3, y + i * 0.045, z1 - 0.3, (x0 + x1) / 2 + 0.56, y + 0.043 + i * 0.045, z1 - 0.1, 0.014, { skip: S.bottom }); }
  },
  laundry(m, x0, x1, y, z0, z1, r, g, h) {
    const rail = y + Math.min(h - 0.35, 1.5), z = (z0 + z1) / 2 - 0.05;
    m.style(L.paint, 0xb9bdbf, 0.75, g).shade(1).tube([x0 - 0.04, rail, z], [x1 + 0.04, rail, z], 0.013, 8);
    for (let x = x0 + 0.16; x < x1 - 0.12; x += r.range(0.1, 0.17)) hung(m, x, rail - 0.03, z, r.pick([0xf4f1e8, 0x9db7cf, 0x2f3a52, 0x4a4c50, 0xe9d9c0, 0x7d3a36, 0xc7cfd3]), r, g);
    for (let x = x0 + 0.16; x < x1 - 0.14; x += 0.34) { const n = r.int(2, 5); for (let i = 0; i < n; i++) { m.style(L.fabric, r.pick([0xf4f1e8, 0xc7d6e2, 0xe8d8c4, 0x8fa0ac]), 0, g).shade(0.95, 0.75); soft(m, x - 0.12, y + i * 0.042, z1 - 0.27, x + 0.13, y + 0.04 + i * 0.042, z1 - 0.06, 0.014, { skip: S.bottom }); } }
  },
  plants(m, x0, x1, y, z0, z1, r) { for (let x = x0 + 0.25; x < x1 - 0.2; x += r.range(0.45, 0.8)) pot(m, 0, x, (z0 + z1) / 2, y, r, r.range(0.7, 1)); },
};

// Framed photograph on a strut.
function frame(m, x, y, z, r, glow) {
  m.push(x, y, z, r.range(-0.2, 0.2)).pitch(-0.2); m.style(L.wood, r.pick([0x5a3b28, 0x2a221e, 0xb5923f]), 0.4, glow).shade(0.95, 0.8);
  bar(m, -0.1, 0, -0.01, -0.082, 0.27, 0.01, 0.003, 3); bar(m, 0.082, 0, -0.01, 0.1, 0.27, 0.01, 0.003, 3); bar(m, -0.082, 0, -0.01, 0.082, 0.018, 0.01, 0.003); bar(m, -0.082, 0.252, -0.01, 0.082, 0.27, 0.01, 0.003);
  m.style(L.paint, 0xefe9dc, 0.2, glow).front(-0.082, 0.018, 0.082, 0.252, 0); m.style(L.paint, r.pick([0x8a7a66, 0x5f7686, 0x7d5a4a]), 0.5, glow).front(-0.055, 0.055, 0.055, 0.215, 0.0015); m.pop();
}

// Dresses a window bed from x0 to x1, its board at y, back z0 to front z1, h of height above.
export function dress(m, theme, x0, x1, y, z0, z1, h, seed, light) {
  const { age } = m; m.age = 0.1;
  (THEMES[theme] ?? THEMES.plants)(m, x0, x1, y, z0, z1, rng(Math.round(seed * 9973) + 7), light * 0.16, h);
  m.age = age;
}

// Shelves against a wall, z = 0 at their back, filled with bottles, tins and cartons.
export function rack(m, x0, x1, y0, y1, r, { rows = 5, deep = 0.3, glow = 0, tint = 0xd4d0c4 } = {}) {
  const rise = (y1 - y0) / rows, { age } = m; m.age = 0.1;
  m.style(L.paint, 0x6a665c, 0, glow * 0.5).shade(0.5).front(x0, y0, x1, y1, 0.004);
  for (let k = 0; k < rows; k++) {
    const y = y0 + k * rise + 0.03;
    m.style(L.paint, tint, 0.3, glow).shade(0.8, 0.5); strip(m, [[0, y - 0.03], [deep, y - 0.03], [deep, y], [0, y]], x0, x1, { r: 0.004, ends: 0 });
    m.style(L.paint, 0xf4f1e6, 0.1, glow).shade(0.95); for (let x = x0 + 0.1; x < x1 - 0.1; x += 0.27) m.front(x, y - 0.025, x + 0.08, y - 0.004, deep + 0.0015);
    for (let x = x0 + 0.05; x < x1 - 0.06;) {
      const kind = r(), n = r.int(2, 5), w = kind < 0.25 ? 0.075 : kind < 0.45 ? 0.085 : r.range(0.07, 0.15), a = r.pick(PACK), b = r.pick(PALE), c = r.pick(PACK), tall = rise * (kind < 0.25 ? r.range(0.62, 0.78) : r.range(0.4, 0.72)), z = deep - 0.07;
      for (let i = 0; i < n && x + w < x1 - 0.04; i++, x += w + 0.004) {
        const q = x + w / 2;
        if (kind < 0.25) { m.style(L.paint, a, 0.75, glow).shade(0.85, 0.6); half(m, q, z, [[0.032, y], [0.034, y + 0.01], [0.034, y + tall * 0.6], [0.013, y + tall * 0.8], [0.013, y + tall * 0.93]], 4); m.style(L.paint, c, 0.4, glow); half(m, q, z, [[0.016, y + tall * 0.9], [0.016, y + tall], [0.001, y + tall]], 4); m.style(L.paint, b, 0.2, glow); half(m, q, z, [[0.035, y + tall * 0.18], [0.035, y + tall * 0.48]], 4); } else if (kind < 0.45) { m.style(L.paint, a, 0.6, glow).shade(0.9, 0.6); half(m, q, z, [[0.038, y], [0.038, y + 0.105], [0.034, y + 0.11], [0.001, y + 0.11]], 5); m.style(L.paint, b, 0.3, glow); half(m, q, z, [[0.039, y + 0.03], [0.039, y + 0.075]], 5); } else { const d = z - r() * 0.03; m.style(L.paint, a, 0.25, glow).shade(0.88, 0.6).box(x, y, 0.06, x + w, y + tall, d + 0.05, S.back | S.bottom); m.style(L.paint, b, 0.2, glow).front(x + w * 0.12, y + tall * 0.45, x + w * 0.88, y + tall * 0.82, d + 0.0515); m.style(L.paint, c, 0.2, glow).front(x + w * 0.25, y + tall * 0.57, x + w * 0.75, y + tall * 0.7, d + 0.053); }
      }
      x += r.range(0.01, 0.06);
    }
  }
  m.style(L.paint, tint, 0.3, glow).shade(0.85, 0.6); for (let i = 0, n = Math.max(1, Math.round((x1 - x0) / 1.2)); i <= n; i++) { const q = x0 + ((x1 - x0) * i) / n; bar(m, q - 0.016, y0, 0, q + 0.016, y1, deep + 0.004, 0.004); }
  bar(m, x0 - 0.016, y1, 0, x1 + 0.016, y1 + 0.03, deep + 0.006, 0.004, 3); m.age = age;
}

// One fish lying along +x, tail to the left: body, belly, tail, eye.
function fish(m, x, y, z, long, back, belly, yaw) {
  m.push(x, y, z, yaw); const h = long * 0.12, n = 7, first = m.count, sides = 6; // the side it lies on is left out
  const girth = [0.12, 0.35, 0.78, 1, 0.98, 0.72, 0.12];
  for (let i = 0; i < n; i++) for (let k = 0; k <= sides; k++) {
    const t = (k / sides - 0.5) * Math.PI * 1.2, c = Math.cos(t), s = Math.sin(t), up = -s; // back to one side, belly to the other, as they lie
    m.style(L.paint, up > 0.15 ? back : belly, 0.72).shade(0.95);
    m.vertex(-long * 0.42 + (long * 0.9 * i) / (n - 1), c * h * 0.5 * girth[i], s * h * girth[i], 0, c, s * 0.6, i * 0.05, k * 0.02);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = first + i * (sides + 1) + k; m.quad(a, a + 1, a + sides + 2, a + sides + 1); }
  m.style(L.paint, back, 0.5).shade(0.9); const e = -long * 0.42; for (const s of [1, -1]) m.triangle(...(s < 0 ? [[e + 0.01, 0.003, 0], [e - long * 0.13, 0.004, h * 0.9 * s], [e - long * 0.06, 0.004, 0]] : [[e + 0.01, 0.003, 0], [e - long * 0.06, 0.004, 0], [e - long * 0.13, 0.004, h * 0.9 * s]]));
  if (!m.thrift) m.style(L.paint, 0xf2f2ea, 0.8).ball(long * 0.4, h * 0.3, -h * 0.1, 0.0065, 0.004, 0.0065, 6, 4);
  m.style(L.paint, 0x0c0d0e, 0.9).ball(long * 0.4, h * 0.36, -h * 0.1, 0.004, 0.003, 0.004, 5, 3);
  m.pop();
}

const CATCH = [[0x2f4f63, 0xd5dcdc, 0.33], [0x46636c, 0xe2e4de, 0.24], [0xb23a30, 0xe8b7a6, 0.36], [0x3b4a3f, 0xcfd0bd, 0.28]];
// Foam box with crushed ice and the catch laid on it, 0.58 by 0.5, rim at y = 0.05.
export function fishTray(m, kind, r) {
  const [back, belly, long] = CATCH[kind % CATCH.length], W = 0.29, D = 0.25;
  const { age } = m; m.age = 0.1; m.style(L.paint, 0xf1f4f2, 0.12).shade(0.95, 0.7); soft(m, -W, -0.1, -D, W, 0.05, D, 0.012, { skip: S.bottom | S.top });
  for (const [x0, z0, x1, z1] of [[-W, -D, W, -D + 0.022], [-W, D - 0.022, W, D], [-W, -D + 0.022, -W + 0.022, D - 0.022], [W - 0.022, -D + 0.022, W, D - 0.022]]) m.shade(1).top(x0 + 0.006, z0 + 0.006, x1 - 0.006, z1 - 0.006, 0.05);
  // Crushed ice: a rough bed of facets, every one tipped another way.
  const nx = 16, nz = 14, at = []; m.style(L.paint, 0xd9e6ea, 0.72);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) at.push([-W + 0.02 + ((2 * W - 0.04) * (i + (i % nx && r.range(-0.4, 0.4)))) / nx, 0.024 + r() * 0.011, -D + 0.02 + ((2 * D - 0.04) * (j + (j % nz && r.range(-0.4, 0.4)))) / nz]);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * (nx + 1) + i; m.shade(r.range(0.84, 1)).triangle(at[q], at[q + nx + 1], at[q + nx + 2]); m.shade(r.range(0.84, 1)).triangle(at[q], at[q + nx + 2], at[q + 1]); }
  const n = Math.round(0.42 / (long * 0.21));
  for (let i = 0; i < n; i++) fish(m, r.range(-0.012, 0.012) - 0.17 + (0.34 * i) / (n - 1), 0.044 + (i % 2) * 0.004, r.range(-0.012, 0.012), long, back, belly, -Math.PI / 2 + r.range(-0.08, 0.08) + 0.12);
  m.age = age;
}

const HARVEST = { fruitOrange: [0xe07f1c, 0.036, 0.94], fruitApple: [0xa8241c, 0.041, 0.92], vegGreen: [0x5d9440, 0.085, 0.9], vegRoot: [0xc46a34, 0.02, 1] };
// Slatted crate heaped with fruit or vegetables, 0.58 by 0.5, rim at y = 0.05.
export function fruitTray(m, stock, r) {
  const W = 0.29, D = 0.25, [tint, size, flat] = HARVEST[stock], shade = (k) => { const f = 1 + r.range(-k, k), c = (s) => Math.min(255, ((tint >> s) & 255) * f); return (c(16) << 16) | (c(8) << 8) | c(0); };
  m.style(L.wood, 0xb8925f, 0.05).shade(0.9, 0.7);
  for (const y of [-0.095, -0.02]) { bar(m, -W, y, D - 0.012, W, y + 0.062, D, 0.003, 3); for (const s of [-1, 1]) { m.push(s * W, 0, 0, (s * Math.PI) / 2); bar(m, -D, y, -0.012, D, y + 0.062, 0, 0.003, 3); m.pop(); } }
  for (const x of [-W + 0.012, W - 0.042]) m.box(x, -0.1, D - 0.03, x + 0.03, 0.045, D - 0.012, S.bottom); bar(m, -W, -0.02, -D, W, 0.042, -D + 0.012, 0.003, 3);
  m.style(L.wood, 0x5a4630).shade(0.35).top(-W + 0.01, -D + 0.01, W - 0.01, D - 0.01, -0.02);
  if (stock === 'vegRoot') { for (let i = 0; i < 20; i++) { const x = -0.24 + (i % 10) * 0.053 + r.range(-0.008, 0.008), y = 0.0 + Math.floor(i / 10) * 0.035, a = r.range(-0.1, 0.1); m.style(L.lysin, shade(0.1), 0.2).shade(0.95).tube([x, y, 0.2], [x + a * 0.2, y + 0.008, -0.1], size, 8, size * 0.45); m.ball(x, y, 0.2, size, size, 0.016, 8, 4); m.style(L.foliage, 0x4f8a3a).tube([x + a * 0.2, y + 0.01, -0.1], [x + a * 0.5, y + 0.03, -0.22], 0.008, 4, 0.016); } return; }
  const nx = Math.floor(0.54 / (size * 2)), nz = Math.floor(0.46 / (size * 2)), round = stock === 'vegGreen' ? L.foliage : L.lysin;
  for (let layer = 0; layer < 2; layer++) for (let j = 0; j < nz - layer; j++) for (let i = 0; i < nx - layer; i++) {
    if (!layer && i && j && i < nx - 1 && j < nz - 1) continue; // hidden under the others
    const x = (i - (nx - layer - 1) / 2) * size * 2.02 + r.range(-0.004, 0.004), z = (j - (nz - layer - 1) / 2) * size * 2.02 + r.range(-0.004, 0.004), y = 0.012 + layer * size * 1.35 + r() * 0.006;
    m.style(round, shade(0.13), round === L.lysin ? 0.45 : 0.1).shade(layer ? 1 : 0.72).ball(x, y, z, size, size * flat, size, layer ? 8 : 6, layer ? 4 : 3);
    if (layer && stock !== 'vegGreen') m.style(L.paint, stock === 'fruitApple' ? 0x3a2a18 : 0x4a6a2a, 0.1).top(x - 0.005, z - 0.005, x + 0.005, z + 0.005, y + size * flat + 0.002);
  }
}

// Price on a slip of card stuck in the goods.
export function price(m, name) { const q = rects[name]; m.style(L.wood, 0xc9ad7c).box(-0.004, 0.02, 0.2, 0.004, 0.21, 0.206); m.picture(q, -0.08, 0.19, 0.08, 0.31, 0.2075); m.push(0, 0, 0.41, Math.PI).style(L.paint, 0xf4f1e6).front(-0.08, 0.19, 0.08, 0.31, 0.2045); m.pop(); }
