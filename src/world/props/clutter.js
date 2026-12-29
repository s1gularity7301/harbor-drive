// Things that gather against walls: air conditioners, gas bottles, meters, pots,
// crates, aerials. Drawn in a wall or ground frame, small parts only up close.
import { rng } from '../../core/math.js';
import { L, S } from '../town/mesher.js';
import { rects } from '../town/signs.js';
import { SPRAY, leafBush, leavesOf } from '../town/plants.js';
import { drum, loft, soft } from './shapes.js';

const LEAF = [0x5d7f3a, 0x46682f, 0x7a8f45, 0x3c5a34, 0x6f8b52];
const POT = [0xa8623e, 0x8a5138, 0x3f4a55, 0xd8d3c6, 0x5a7a86, 0x7c6a55];

// Outdoor unit; with `up` a white duct climbs the wall behind it.
export function airCon(m, lod, x, y, z, { up = 0, bracket = false } = {}) {
  const f = z + 0.28;
  if (lod) {
    m.style(L.paint, 0xd6d4ca, 0.2).shade(0.9).box(x - 0.39, y + 0.06, z, x + 0.39, y + 0.6, f, S.front);
    if (m.plain) { m.picture(rects.ac, x - 0.39, y + 0.06, x + 0.39, y + 0.6, f); return; }
    m.front(x - 0.39, y + 0.06, x + 0.39, y + 0.6, f);
    m.style(L.paint, 0x3a3c3c, 0.1).shade(0.6).plate(x - 0.095, y + 0.325, f + 0.012, 0.225, 12); // the fan
    if (up > 0) m.style(L.paint, 0xcfcabb, 0.1).shade(0.9).box(x + 0.44, y + 0.34, 0, x + 0.512, y + up, 0.062, S.back | S.top | S.bottom);
    return;
  }
  m.style(L.paint, 0xd6d4ca, 0.3).shade(0.95, 0.8);
  soft(m, x - 0.39, y + 0.06, z, x + 0.39, y + 0.585, f, 0.012, { skip: S.back | S.top });
  soft(m, x - 0.397, y + 0.572, z - 0.004, x + 0.397, y + 0.602, f + 0.008, 0.009); // lid
  // Fan behind its guard, off centre as it always is.
  const cx = x - 0.095, cy = y + 0.325;
  m.style(L.paint, 0xc9c7bd, 0.3).ring(cx, cy, f, 0.232, 0.013, 20, 4);
  m.style(L.paint, 0x1b1d1e, 0.1).shade(0.45).plate(cx, cy, f + 0.0015, 0.225, 20);
  m.style(L.paint, 0x5b5f61, 0.3).shade(0.55);
  for (let i = 0; i < 3; i++) { const t = i * 2.094 + x, c = Math.cos(t), q = Math.sin(t), g = (r, a) => [cx + r * (c * Math.cos(a) - q * Math.sin(a)), cy + r * (q * Math.cos(a) + c * Math.sin(a)), f + 0.003]; m.face(g(0.05, -0.5), g(0.2, -0.42), g(0.2, 0.5), g(0.05, 0.5)); }
  m.style(L.paint, 0xd2d0c6, 0.3).shade(1);
  for (const r of m.thrift ? [0.13] : [0.07, 0.125, 0.18]) m.ring(cx, cy, f + 0.014, r, 0.0035, 16, 3);
  for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI, c = Math.cos(t) * 0.228, q = Math.sin(t) * 0.228; m.tube([cx - c, cy - q, f + 0.012], [cx + c, cy + q, f + 0.012], 0.0035, 3); }
  drum(m, cx, cy, [[0.036, f], [0.036, f + 0.018], [0.03, f + 0.022]], 10);
  // Seam of the service panel, maker's badge, cover over the pipe joints, drain.
  m.style(L.paint, 0x55575a).shade(0.7).box(x + 0.196, y + 0.075, f - 0.002, x + 0.2, y + 0.565, f + 0.001, S.back);
  m.style(L.paint, 0x7d8b96, 0.5).shade(1).box(x + 0.245, y + 0.52, f - 0.002, x + 0.345, y + 0.535, f + 0.002, S.back);
  m.style(L.paint, 0xcfcdc3, 0.3).shade(0.9); soft(m, x + 0.385, y + 0.1, z + 0.07, x + 0.43, y + 0.36, f - 0.05, 0.01, { skip: S.left });
  m.style(L.paint, 0xe4e1d6, 0.1).shade(0.85).path(up > 0 ? [[x + 0.41, y + 0.34, z + 0.12], [x + 0.455, y + 0.42, z + 0.07], [x + 0.475, y + 0.5, 0.05]] : [[x + 0.41, y + 0.34, z + 0.12], [x + 0.43, y + 0.5, z + 0.06], [x + 0.43, y + 0.62, -0.02]], 0.026, 7);
  if (!bracket) { m.style(L.paint, 0x4a4c4d, 0.1); for (const e of [-0.28, 0.28]) soft(m, x + e - 0.05, y - 0.02, z - 0.01, x + e + 0.05, y + 0.06, f + 0.03, 0.012, { skip: S.bottom }); }
  else { m.style(L.paint, 0x8d9090, 0.35); for (const e of [-0.3, 0.3]) { m.box(x + e - 0.02, y + 0.02, 0, x + e + 0.02, y + 0.06, f + 0.02); m.box(x + e - 0.02, y - 0.3, 0, x + e + 0.02, y + 0.02, 0.012, S.back); m.tube([x + e, y - 0.27, 0.01], [x + e, y + 0.03, f - 0.03], 0.012, 5); } }
  if (up > 0) { m.style(L.paint, 0xcfcabb, 0.1).shade(0.9); soft(m, x + 0.44, y + 0.44, 0, x + 0.512, y + up, 0.062, 0.012, { skip: S.back }); soft(m, x + 0.43, y + 0.44, 0, x + 0.522, y + 0.52, 0.074, 0.01, { skip: S.back }); soft(m, x + 0.43, y + up - 0.05, 0, x + 0.522, y + up + 0.05, 0.1, 0.02, { skip: S.back }); }
}

export function gasBottles(m, lod, x, y, z, n = 2) {
  if (lod) {
    for (let i = 0; i < n; i++) {
      const c = x + i * 0.4; m.style(L.paint, 0x9da2a0, 0.15).shade(0.9);
      if (m.plain || lod > 1) m.box(c - 0.16, y, z, c + 0.16, y + 1.2, z + 0.32, S.back | S.bottom); else m.lathe(c, z + 0.2, [[0.181, y], [0.181, y + 1.0], [0.1, y + 1.14], [0.098, y + 1.3]], 9);
    }
    return;
  }
  const at = z + 0.2, TAU = Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const c = x + i * 0.4;
    m.style(L.paint, 0x8d9290, 0.25).shade(0.7).lathe(c, at, [[0.145, y], [0.145, y + 0.06]], 14, false); // foot ring
    m.style(L.paint, i % 2 ? 0xa3a8a6 : 0x999e9c, 0.35).shade(0.95);
    m.lathe(c, at, [[0.12, y + 0.03], [0.165, y + 0.055], [0.181, y + 0.11], [0.181, y + 0.545]], 16, false);
    if (!m.thrift) m.lathe(c, at, [[0.1835, y + 0.545], [0.1845, y + 0.552], [0.1835, y + 0.56]], 16, false); // weld
    m.lathe(c, at, [[0.181, y + 0.56], [0.181, y + 0.98], [0.172, y + 1.05], [0.14, y + 1.11], [0.085, y + 1.145], [0.045, y + 1.15]], 16);
    // Guard round the valve, open towards the front.
    m.style(L.paint, 0x8f9492, 0.35);
    for (let k = 0; k < 9; k++) {
      const a = 0.62 + (k / 9) * (TAU - 1.24) - Math.PI / 2 + Math.PI, b = 0.62 + ((k + 1) / 9) * (TAU - 1.24) - Math.PI / 2 + Math.PI, R = 0.098, lo = y + 1.12, hi = y + 1.31;
      const A = [c - Math.cos(a) * R, at + Math.sin(a) * R], B = [c - Math.cos(b) * R, at + Math.sin(b) * R];
      m.shade(0.9, 0.6).face([A[0], lo, A[1]], [B[0], lo, B[1]], [B[0], hi, B[1]], [A[0], hi, A[1]]); if (m.thrift) continue;
      m.shade(0.55, 0.4).face([B[0], lo, B[1]], [A[0], lo, A[1]], [A[0], hi, A[1]], [B[0], hi, B[1]]); m.shade(1).tube([A[0], hi, A[1]], [B[0], hi, B[1]], 0.007, 4);
    }
    m.style(L.paint, 0xb08a45, 0.7).cylinder(c, y + 1.14, at, 0.017, y + 1.235, 0.017, 7); m.tube([c, y + 1.19, at], [c, y + 1.19, at + 0.05], 0.012, 6);
    m.style(L.paint, 0x2f6b46, 0.4).cylinder(c, y + 1.235, at, 0.032, y + 1.26, 0.03, 9);
    // Stencilled words and the paper tag with the test date.
    m.style(L.paint, 0xb23a2c, 0.2).shade(1); for (let k = 0; k < 4; k++) { const a = -0.33 + k * 0.17; m.push(c, 0, at, a + 0.08); m.box(-0.011, y + 0.71, 0.179, 0.011, y + 0.765, 0.1822, S.back); m.pop(); }
    m.style(L.paint, 0xe9e6d8, 0.1); m.push(c, 0, at, 0.1); m.box(-0.045, y + 0.84, 0.176, 0.045, y + 0.92, 0.1815, S.back); m.pop();
    m.style(L.paint, 0xd8621f, 0.3).path([[c, y + 1.19, at + 0.05], [c + 0.03, y + 1.33, at + 0.05], [c * 0.5 + (x + (n - 1) * 0.2) * 0.5, y + 1.42, at - 0.05], [x + (n - 1) * 0.2, y + 1.45, 0.07]], 0.0085, 5);
  }
  // Regulator on the wall, its pipe, and the chain that keeps them standing.
  const mid = x + (n - 1) * 0.2;
  m.style(L.paint, 0xb9bdba, 0.5).shade(0.95); soft(m, mid - 0.055, y + 1.41, 0, mid + 0.055, y + 1.5, 0.09, 0.014, { skip: S.back }); drum(m, mid, y + 1.455, [[0.045, 0.09], [0.045, 0.108], [0.03, 0.118]], 12);
  m.style(L.paint, 0xd0ccbe, 0.3).path([[mid + 0.055, y + 1.455, 0.05], [mid + 0.16, y + 1.455, 0.05], [mid + 0.16, y + 1.75, 0.04]], 0.013, 6);
  m.style(L.paint, 0x7d8280, 0.6);
  if (m.thrift) return;
  for (const h of [0.8]) for (let i = 0; i < n; i++) { const c = x + i * 0.4; m.path([[c - 0.2, y + h, at - 0.02], [c - 0.135, y + h - 0.004, at + 0.135], [c, y + h - 0.008, at + 0.189], [c + 0.135, y + h - 0.004, at + 0.135], [c + 0.2, y + h, at - 0.02]], 0.0065, 4); }
  m.tube([x - 0.2, y + 0.8, at - 0.02], [x - 0.22, y + 0.82, 0], 0.0065, 4); m.tube([x + (n - 0.5) * 0.4, y + 0.8, at - 0.02], [x + (n - 0.5) * 0.4 + 0.02, y + 0.82, 0], 0.0065, 4);
}

// Electricity meter: drum with a glass front on a grey board, terminal cover below.
export function meterBox(m, x, y, lod = 0) {
  if (m.plain) { m.picture(rects.meter, x, y, x + 0.26, y + 0.34, 0.13); m.style(L.paint, 0x9b9e9a).box(x, y, 0, x + 0.26, y + 0.34, 0.13, S.front | S.back); return; }
  const cx = x + 0.13, cy = y + 0.205, [a, b, c, d] = rects.meter, dial = [a + (c - a) * 0.129, b + (d - b) * 0.289, a + (c - a) * 0.871, b + (d - b) * 0.867];
  m.style(L.paint, 0xa9aca6, 0.2).shade(0.95, 0.8);
  if (lod) {
    m.box(x, y - 0.03, 0, x + 0.26, y + 0.37, 0.03, S.back | S.bottom); m.style(L.paint, 0x6d7273, 0.4).shade(0.9); drum(m, cx, cy, [[0.105, 0.03], [0.1, 0.11]], 8, false);
    m.style(L.sign, 0xf2f2ee); m.plate(cx, cy, 0.11, 0.095, 8, dial); return;
  }
  soft(m, x, y - 0.03, 0, x + 0.26, y + 0.37, 0.03, 0.008, { skip: S.back });
  m.style(L.paint, 0x6d7273, 0.35); soft(m, cx - 0.075, y + 0.0, 0.03, cx + 0.075, y + 0.105, 0.085, 0.012, { skip: S.back });
  m.style(L.paint, 0x33373a, 0.45).shade(0.9); drum(m, cx, cy, m.thrift ? [[0.108, 0.03], [0.104, 0.081]] : [[0.108, 0.03], [0.108, 0.075], [0.1, 0.082]], 18, false);
  m.style(L.paint, 0xcfd6d8, 0.8).shade(1); drum(m, cx, cy, [[0.097, 0.08], [0.096, 0.11], [0.089, 0.121]], 18, false);
  m.style(L.sign, 0xf2f2ee); m.plate(cx, cy, 0.1205, 0.09, m.about(18), dial);
  // The conduit runs down a little and turns into the wall through a sealed collar.
  m.style(L.paint, 0x8b8f8c, 0.2).shade(0.85).path([[cx, y - 0.03, 0.052], [cx, y - 0.44, 0.052], [cx, y - 0.475, 0.04], [cx, y - 0.49, 0.0]], 0.016, m.thrift ? 5 : 8); if (!m.thrift) drum(m, cx, y - 0.487, [[0.034, 0], [0.034, 0.008], [0.02, 0.016]], 10);
  m.box(cx - 0.03, y - 0.3, 0, cx + 0.03, y - 0.275, 0.07, S.back);
}

// Rain pipe from the gutter to the drain.
export function downpipe(m, lod, x, y0, y1, tint, out = 0.07) {
  m.style(L.paint, tint, 0.15).shade(0.8, 0.7);
  if (lod) { m.tube([x, y0, out], [x, y1 - 0.38, out], 0.033, 4); m.tube([x, y1 - 0.38, out], [x, y1, out + 0.42], 0.033, 4); return; }
  const { age } = m; m.age = Math.min(age, 0.5);
  m.path([[x, y0 + 0.1, out], [x, y1 - 0.42, out], [x, y1 - 0.35, out + 0.03], [x, y1 - 0.05, out + 0.37], [x, y1, out + 0.42]], 0.033, 9);
  m.tube([x, y0 + 0.1, out], [x, y0 + 0.02, out + 0.07], 0.033, 9); m.lathe(x, out, [[0.037, y1 - 0.49], [0.04, y1 - 0.48], [0.04, y1 - 0.44], [0.037, y1 - 0.43]], 10, false); // shoe and socket
  for (let y = y0 + 0.8; y < y1 - 0.5; y += 1.5) { m.lathe(x, out, [[0.034, y], [0.039, y + 0.002], [0.039, y + 0.026], [0.034, y + 0.028]], 10, false); m.box(x - 0.012, y + 0.002, 0, x + 0.012, y + 0.026, out - 0.03, S.back | S.front); }
  m.age = age;
}

// Bush: a few lumpy balls with leaves standing off them.
export function shrub(m, x, y, z, r, h, tint, lod, random) {
  if (m.leaves) { leafBush(m, x, y, z, r, h, tint, random, { spray: r > 0.6 ? SPRAY.broad : SPRAY.small, share: m.plain ? 0.6 : 1 }); return; }
  m.style(L.foliage, tint).shade(1, 0.45);
  if (lod > 1) { m.ball(x, y + h * 0.36, z, r, h * 0.64, r, 6, 4); return; } // sunk into the ground: a mound, not a cone on its tip
  if (lod) { const k = m.paired ? 0.8 : 1; m.ball(x, y + h / 2, z, r * k, (h / 2) * k, r * k, 6, 3); return; } // inside its leaves, which are seen as far
  const big = Math.min(2.6, Math.max(1, r / 0.42)), fine = big > 1.3 ? 2 : 0;
  for (let i = 0; i < 4; i++) {
    const a = i * 2.4 + random() * 2, q = i ? r * 0.4 : 0, k = i ? random.range(0.5, 0.68) : 0.78, v = i ? random.range(0.35, 0.75) : 0.5;
    m.shade(0.55 + 0.45 * v);
    m.ball(x + Math.cos(a) * q, y + h * v, z + Math.sin(a) * q, r * k, h * 0.5 * k, r * k, 7 + fine, 4 + fine);
  }
  const n = Math.round(20 * big * big);
  for (let i = 0; i < n; i++) {
    const a = i * 2.399 + random() * 0.6, v = (i + 0.5) / n, q = r * (0.45 + 0.6 * Math.sin(Math.PI * Math.min(0.95, v * 0.85 + 0.14))), c = Math.cos(a), s = Math.sin(a);
    const px = x + c * q * 0.86, pz = z + s * q * 0.86, py = y + h * (0.1 + 0.84 * v), w = random.range(0.022, 0.042) * big, k = random.range(0.06, 0.11) * big, up = random.range(-0.02, 0.06);
    const A = [px, py, pz], T = [px + c * k, py + up, pz + s * k], l = [px + c * k * 0.5 - s * w, py + up * 0.6 + 0.012, pz + s * k * 0.5 + c * w], q2 = [px + c * k * 0.5 + s * w, py + up * 0.6 + 0.012, pz + s * k * 0.5 - c * w];
    m.shade(0.55 + 0.45 * v);
    m.face(A, l, T, q2, 0, 0, 0.1, 0.1); m.face(A, q2, T, l, 0, 0, 0.1, 0.1);
  }
}

export function pot(m, lod, x, z, y, r0, size = 1) {
  const random = rng(Math.floor(r0() * 1e9)); // its own draws, so that the next one stands where it does at every level
  const r = random.range(0.11, 0.19) * size, h = r * random.range(1.4, 2);
  const tint = random.pick(POT), leaf = random.pick(LEAF), tall = random.range(0.25, 0.7) * size, wide = r * random.range(1.1, 1.7), flower = random.chance(0.4) ? random.pick([0xd8527a, 0xe8c040, 0xe9e6e0, 0xc23a2c]) : 0;
  if (lod) {
    m.style(L.lysin, tint).shade(0.9).lathe(x, z, [[r * 0.75, y], [r * 1.06, y + h]], 7, false); m.style(L.dirt, 0x54422f).disc(x, y + h * 0.95, z, r, 6);
    if (random() > 0.46) shrub(m, x, y + h * 0.8, z, wide, Math.max(0.24, tall), leaf, 1, random); // the others are all leaves
    return;
  }
  m.style(L.lysin, tint).shade(0.9);
  m.lathe(x, z, [[r * 0.72, y], [r, y + h * 0.9], [r * 1.08, y + h * 0.9], [r * 1.08, y + h]], 9, false);
  m.style(L.dirt, 0x54422f).disc(x, y + h * 0.93, z, r, 8);
  const g = leavesOf(m), kind = random();
  if (g && kind < 0.24) { g.style(0, leaf); g.tuft(SPRAY.strap, x, y + h * 0.86, z, wide * 2.6, tall * 1.15, 4, kind * 20); return; }
  if (g && kind < 0.36) { g.style(0, leaf); g.tuft(SPRAY.stem, x, y + h * 0.86, z, wide * 1.8, tall * 1.5 + 0.15, 3, kind * 20); m.style(L.wood, 0xb79b62).tube([x + 0.03, y + h * 0.8, z], [x + 0.03, y + h + tall * 1.3, z], 0.007, 4); return; }
  if (g && kind < 0.46) { // small trained pine
    m.style(L.wood, 0x5a4534).tube([x, y + h * 0.8, z], [x + 0.05, y + h + tall * 0.45, z], 0.018, 5, 0.012); m.tube([x + 0.05, y + h + tall * 0.45, z], [x - 0.03, y + h + tall * 0.95, z + 0.02], 0.012, 5, 0.006);
    g.style(0, 0x3f5c34);
    for (const [dx, dy, k] of [[0.13, 0.42, 1], [-0.12, 0.66, 0.9], [-0.02, 1.0, 0.8]]) for (const roll of [0, 1.3]) g.card(SPRAY.pine, [x + dx * size, y + h + tall * dy, z], [0, 0.94, roll ? 0.3 : -0.3], 0.32 * k * size, 0.3 * k * size, roll, [0, 1, 0], 1);
    return;
  }
  if (g) { leafBush(m, x, y + h * 0.8, z, wide, Math.max(0.24, tall), leaf, random, { spray: kind > 0.75 ? SPRAY.broad : SPRAY.small, flower }); return; }
  shrub(m, x, y + h * 0.85, z, wide, tall, leaf, 0, random);
  if (flower) { m.style(L.plaster, flower); for (let i = 0; i < 6; i++) { const a = i * 2.4; m.ball(x + Math.cos(a) * wide * 0.8, y + h + tall * (0.4 + 0.09 * i), z + Math.sin(a) * wide * 0.8, 0.028, 0.022, 0.028, 5, 3); } }
}

// Row of assorted pots, sometimes on a shelf of planks and blocks.
export function pots(m, lod, x0, x1, z, y, random) {
  if (m.plain) return; // a few pixels at that distance
  const shelf = random.chance(0.35) && x1 - x0 > 0.9;
  if (shelf) {
    m.style(L.wood, 0x8f8068).shade(0.85); m.box(x0, y + 0.3, z - 0.15, x1, y + 0.34, z + 0.12);
    m.style(L.block, 0xa9a79f); for (const q of [x0 + 0.1, x1 - 0.25]) m.box(q, y, z - 0.12, q + 0.14, y + 0.3, z + 0.1, S.bottom | S.top);
  }
  for (let x = x0 + 0.15; x < x1 - 0.1; x += random.range(0.3, 0.5)) pot(m, lod, x, z + random.range(-0.03, 0.05), y + (shelf ? 0.34 : 0), random, shelf ? 0.8 : 1);
}

// Stackable box for fish: ribbed walls below a wide rim, a grip hole at each end.
export function crate(m, x, y, z, tint, w = 0.6, d = 0.4, h = 0.27, lod = 0) {
  m.style(L.paint, tint, 0.3);
  const X = w / 2, Z = d / 2;
  if (lod) {
    m.shade(0.92, 0.7).box(x - X, y, z - Z, x + X, y + h, z + Z, S.bottom | S.top);
    if (m.plain) { m.top(x - X, z - Z, x + X, z + Z, y + h); return; }
    m.shade(0.55).top(x - X, z - Z, x + X, z + Z, y + h - 0.02);
    m.style(L.paint, 0x14181c).shade(0.4); m.right(z - 0.055, y + h * 0.58, z + 0.055, y + h * 0.72, x + X + 0.004); m.left(z - 0.055, y + h * 0.58, z + 0.055, y + h * 0.72, x - X - 0.004);
    m.style(L.paint, 0xe6e8e4, 0.1).shade(0.95).front(x - 0.05, y + h * 0.54, x + 0.05, y + h * 0.7, z + Z + 0.004); return;
  }
  const e = 0.014, t = 0.012, rim = y + h - 0.045, x0 = x - X + e, x1 = x + X - e, z0 = z - Z + e, z1 = z + Z - e;
  m.shade(0.86, 0.62); m.front(x0, y, x1, rim, z1); m.back(x0, y, x1, rim, z0); m.right(z0, y, z1, rim, x1); m.left(z0, y, z1, rim, x0);
  m.shade(1, 0.9);
  // Rim: a bevelled band all round, with its own top edge.
  soft(m, x - X, rim, z + Z - e - t, x + X, y + h, z + Z, 0.005); soft(m, x - X, rim, z - Z, x + X, y + h, z - Z + e + t, 0.005);
  m.box(x + X - e - t, rim, z - Z + e + t, x + X, y + h, z + Z - e - t, S.front | S.back); m.box(x - X, rim, z - Z + e + t, x - X + e + t, y + h, z + Z - e - t, S.front | S.back);
  // Ribs and the ledge the next box sits on.
  m.shade(0.96, 0.75);
  for (const q of [-0.62, -0.2, 0.2, 0.62]) { const c = x + q * X; m.box(c - 0.008, y, z1, c + 0.008, rim, z + Z - 0.003, S.back | S.top | S.bottom); if (!m.thrift) m.box(c - 0.008, y, z - Z + 0.003, c + 0.008, rim, z0, S.front | S.top | S.bottom); }
  for (const q of [-0.5, 0.5]) { const c = z + q * Z; m.box(x1, y, c - 0.008, x + X - 0.003, rim, c + 0.008, S.left | S.top | S.bottom); m.box(x - X + 0.003, y, c - 0.008, x0, rim, c + 0.008, S.right | S.top | S.bottom); }
  const l = y + h * 0.42; m.front(x0, l, x1, l + 0.012, z1 + 0.006); m.top(x0, z1, x1, z1 + 0.006, l + 0.012); if (!m.thrift) { m.back(x0, l, x1, l + 0.012, z0 - 0.006); m.top(x0, z0 - 0.006, x1, z0, l + 0.012); }
  // Grip holes, and a label moulded into the front.
  m.style(L.paint, 0x14181c).shade(0.4); m.right(z - 0.055, y + h * 0.58, z + 0.055, y + h * 0.72, x1 + 0.002); m.left(z - 0.055, y + h * 0.58, z + 0.055, y + h * 0.72, x0 - 0.002);
  m.style(L.paint, 0xe6e8e4, 0.1).shade(0.95); m.front(x - 0.05, y + h * 0.54, x + 0.05, y + h * 0.7, z1 + 0.0015);
  // Inside: walls in shadow and a wet floor.
  m.style(L.paint, tint, 0.35).shade(0.75, 0.3);
  const a0 = x - X + e + t, a1 = x + X - e - t, b0 = z - Z + e + t, b1 = z + Z - e - t;
  m.front(a0, y + 0.02, a1, y + h - 0.004, b0); m.back(a0, y + 0.02, a1, y + h - 0.004, b1); m.right(b0, y + 0.02, b1, y + h - 0.004, a0); m.left(b0, y + 0.02, b1, y + h - 0.004, a1);
  m.shade(0.38).top(a0, b0, a1, b1, y + 0.02);
}

export function crateStack(m, lod, x, z, y, random, n = 4) {
  const tint = random.pick([0x2c6db5, 0xe3b62f, 0x2c6db5, 0xc7c9c4, 0x3b8a5a]);
  if (lod > 1) { crate(m, x, y, z, tint, 0.6, 0.4, 0.27 * n, lod); return; }
  for (let i = 0; i < n; i++) crate(m, x + random.range(-0.02, 0.02), y + i * 0.27, z + random.range(-0.02, 0.02), random.chance(0.15) ? 0xe3b62f : tint, 0.6, 0.4, 0.27, lod);
}

// Television aerial on a mast, stayed at the ridge.
export function aerial(m, lod, x, y, z, yaw, h = 1.9) {
  m.push(x, y, z, yaw);
  m.style(L.paint, 0x8f9496, 0.4);
  if (lod) { // against the sky, from below
    m.tube([0, 0, 0], [0, h, 0], 0.016, 3); m.tube([0, h - 0.08, -0.55], [0, h - 0.08, 0.6], 0.011, 3); m.bottom(-0.34, -0.01, 0.34, 0.01, h - 0.5); for (const s of [-0.307, 0.293]) m.bottom(s, -0.36, s + 0.014, 0.36, h - 0.5);
    for (let i = 0; i < 9; i++) { const z0 = -0.5 + i * 0.13, w = 0.15 + 0.012 * i; m.bottom(-w, z0 - 0.007, w, z0 + 0.007, h - 0.08); }
    m.pop(); return;
  }
  m.tube([0, 0, 0], [0, h, 0], 0.016, 5);
  m.tube([0, h - 0.08, -0.55], [0, h - 0.08, 0.6], 0.011, 4);
  for (let i = 0; i < 9; i++) { const z0 = -0.5 + i * 0.13, w = 0.15 + 0.012 * i; m.tube([-w, h - 0.08, z0], [w, h - 0.08, z0], 0.006, 3); }
  m.tube([-0.34, h - 0.5, 0], [0.34, h - 0.5, 0], 0.01, 4);
  for (const s of [-1, 1]) m.tube([s * 0.3, h - 0.5, -0.36], [s * 0.3, h - 0.5, 0.36], 0.007, 3);
  m.pop();
}

export function dish(m, lod, x, y, z) {
  m.push(x, y, z, 0.5).pitch(-0.7);
  m.style(L.paint, 0xd9d8d2, 0.2).ball(0, 0, 0, 0.24, 0.24, 0.05, lod ? 8 : 10, lod ? 3 : 5);
  m.style(L.paint, 0x7c7f80).tube([0, -0.2, 0.02], [0, -0.05, 0.3], 0.01, lod ? 3 : 4);
  m.pop();
}

export function mailbox(m, x, y, tint = 0x9b2f28, lod = 0) {
  const simple = lod > 0 || m.plain;
  m.style(L.paint, tint, 0.45).shade(1, 0.85);
  if (simple) m.box(x, y, 0.0, x + 0.34, y + 0.24, 0.14, S.back);
  else { soft(m, x, y, 0, x + 0.34, y + 0.215, 0.13, 0.012, { skip: S.back | S.top }); soft(m, x - 0.008, y + 0.2, 0, x + 0.348, y + 0.245, 0.15, 0.012, { skip: S.back }); }
  m.style(L.paint, 0x1a1817).shade(0.5).front(x + 0.04, y + 0.15, x + 0.3, y + 0.18, simple ? 0.145 : 0.1315);
  if (!simple) { m.style(L.paint, 0xe8e6de, 0.2).shade(1).front(x + 0.1, y + 0.08, x + 0.24, y + 0.115, 0.1315); m.style(L.paint, 0xaeb2b2, 0.7); drum(m, x + 0.29, y + 0.06, [[0.012, 0.13], [0.012, 0.138]], 8); }
}

export function bucket(m, x, z, y, tint = 0x3f78b0, lod = 0) {
  m.style(L.paint, tint, 0.4).shade(1, 0.8);
  if (lod) { m.lathe(x, z, [[0.1, y], [0.15, y + 0.27]], 7, false); m.shade(0.45).disc(x, y + 0.25, z, 0.145, 7); return; }
  if (m.plain) { m.lathe(x, z, [[0.11, y], [0.15, y + 0.26], [0.155, y + 0.27], [0.14, y + 0.27], [0.1, y + 0.03]], 9, false); return; }
  m.lathe(x, z, [[0.1, y], [0.112, y + 0.012], [0.138, y + 0.215]], 16, false); m.lathe(x, z, [[0.144, y + 0.215], [0.146, y + 0.236], [0.15, y + 0.255], [0.158, y + 0.262], [0.156, y + 0.272], [0.146, y + 0.27]], 16, false);
  m.shade(0.55, 0.4).lathe(x, z, [[0.146, y + 0.27], [0.107, y + 0.02]], 16, false); m.shade(0.4).disc(x, y + 0.02, z, 0.108, 16);
  m.style(L.paint, 0x9aa0a2, 0.6).shade(1); const p = []; for (let i = 0; i <= 8; i++) { const t = (i / 8) * Math.PI; p.push([x + Math.cos(t) * 0.152, y + 0.235 - Math.sin(t) * 0.03 + 0.02, z + 0.012 + Math.sin(t) * 0.155]); } m.path(p, 0.0035, 4);
}

export function wheelieBin(m, lod, x, z, y, tint) {
  m.style(L.paint, tint, 0.3).shade(0.95, 0.75);
  if (lod) { m.box(x - 0.24, y + 0.05, z - 0.27, x + 0.24, y + 0.92, z + 0.25, S.bottom); if (lod < 2) m.box(x - 0.27, y + 0.92, z - 0.3, x + 0.27, y + 0.99, z + 0.3); return; }
  // Body narrows downwards, a collar stiffens the mouth, the lid is domed and hinged at the back.
  loft(m, x, z - 0.01, [[y + 0.03, 0.19, 0.2, 0.045], [y + 0.055, 0.2, 0.21, 0.05], [y + 0.84, 0.246, 0.272, 0.05]], { cap: false });
  loft(m, x, z - 0.005, [[y + 0.84, 0.262, 0.288, 0.05], [y + 0.9, 0.268, 0.294, 0.05]], { cap: false }); m.shade(0.5).box(x - 0.24, y + 0.838, z - 0.25, x + 0.24, y + 0.842, z + 0.25, S.top | S.front | S.back | S.left | S.right);
  m.shade(1); loft(m, x, z, [[y + 0.902, 0.274, 0.302, 0.05], [y + 0.94, 0.274, 0.302, 0.05], [y + 0.965, 0.25, 0.276, 0.05], [y + 0.982, 0.17, 0.19, 0.05]]);
  soft(m, x - 0.1, y + 0.905, z + 0.296, x + 0.1, y + 0.935, z + 0.33, 0.01, { skip: S.back });
  for (const q of [-0.09, 0, 0.09]) m.box(x + q - 0.006, y + 0.3, z + 0.2, x + q + 0.006, y + 0.72, z + 0.262, S.back);
  m.style(L.paint, 0x2b2d2f, 0.2).tube([x - 0.2, y + 0.93, z - 0.335], [x + 0.2, y + 0.93, z - 0.335], 0.014, 6); for (const q of [-0.18, 0.18]) m.box(x + q - 0.02, y + 0.88, z - 0.345, x + q + 0.02, y + 0.945, z - 0.29);
  for (const q of [-1, 1]) { m.push(x + q * 0.215, y + 0.1, z - 0.2, (q * Math.PI) / 2); m.style(L.paint, 0x1c1d1f, 0.15).shade(0.85); drum(m, 0, 0, [[0.09, -0.02], [0.1, -0.014], [0.1, 0.022], [0.088, 0.03]], 14); m.style(L.paint, 0x6f7476, 0.3); drum(m, 0, 0, [[0.05, 0.03], [0.046, 0.034]], 10); m.pop(); }
  m.style(L.paint, 0xe9e7dc, 0.2).shade(1).front(x - 0.075, y + 0.76, x + 0.075, y + 0.82, z + 0.268);
}

// Bench of planks on iron legs.
export function bench(m, lod, x, z, y, w = 1.5, tint = 0x8a6a48, backrest = false) {
  const plank = (y0, z0, y1, z1) => { m.style(L.wood, tint, 0.1).shade(1, 0.85); if (lod || m.plain) m.box(x - w / 2, y0, z0, x + w / 2, y1, z1); else soft(m, x - w / 2, y0, z0, x + w / 2, y1, z1, 0.006, { turn: true }); };
  if (lod) plank(y + 0.4, z - 0.18, y + 0.445, z + 0.18); else for (const q of [-0.185, -0.057, 0.071]) plank(y + 0.415, z + q, y + 0.45, z + q + 0.114);
  if (backrest) { if (lod) plank(y + 0.58, z - 0.2, y + 0.82, z - 0.17); else for (const q of [0.6, 0.73]) plank(y + q, z - 0.225 - (q - 0.6) * 0.2, y + q + 0.105, z - 0.197 - (q - 0.6) * 0.2); }
  m.style(L.paint, 0x3d4143, 0.4).shade(0.95, 0.75);
  for (const s of [-1, 1]) {
    const c = x + s * (w / 2 - 0.17);
    if (lod) { m.box(c - 0.03, y, z - 0.16, c + 0.03, y + 0.4, z + 0.16, S.top | S.bottom); continue; }
    m.box(c - 0.022, y + 0.39, z - 0.19, c + 0.022, y + 0.415, z + 0.185); for (const [q, r] of [[-0.15, -0.2], [0.15, 0.19]]) { m.tube([c, y + 0.4, z + q], [c, y + 0.02, z + r], 0.018, 6); m.cylinder(c, y, z + r, 0.035, y + 0.022, 0.032, 9); }
    m.tube([c, y + 0.17, z - 0.18], [c, y + 0.17, z + 0.172], 0.011, 5);
    if (backrest) m.path([[c, y + 0.4, z - 0.17], [c, y + 0.58, z - 0.236], [c, y + 0.85, z - 0.286]], 0.016, 6);
    m.style(L.paint, 0x9ea3a4, 0.7); for (const q of [-0.128, 0, 0.128]) drumTop(m, c, y + 0.4515, z + q); m.style(L.paint, 0x3d4143, 0.4).shade(0.95, 0.75);
  }
}
// Bolt head lying on a plank.
function drumTop(m, x, y, z) { m.cylinder(x, y - 0.003, z, 0.009, y, 0.007, 6); }

// ---- small things at the foot of a house: x along the wall, wall at z = 0 ----------
// Fish boxes of white foam, stacked, or planted with greens once they leak.
export function foamBoxes(m, lod, x, z, y, random) {
  const planted = random.chance(0.5), n = planted ? random.int(1, 3) : 1, g = leavesOf(m);
  for (let i = 0; i < n; i++) {
    const c = x + (i - (n - 1) / 2) * 0.62, high = planted ? 1 : random.int(2, 4);
    for (let k = 0; k < high; k++) {
      const q = c + (planted ? 0 : random.range(-0.03, 0.03)), b = y + k * 0.23;
      m.age = 0.45; m.style(L.plaster, 0xe9ecea).shade(1, 0.85);
      if (lod) { m.box(q - 0.28, b, z - 0.17, q + 0.28, b + 0.21, z + 0.17, S.bottom | S.back); continue; }
      loft(m, q, z, [[b, 0.262, 0.152, 0.025], [b + 0.168, 0.28, 0.17, 0.028]], { cap: false });
      m.style(L.plaster, 0xf4f6f4); loft(m, q, z, planted ? [[b + 0.166, 0.286, 0.176, 0.03], [b + 0.214, 0.29, 0.18, 0.03]] : [[b + 0.166, 0.286, 0.176, 0.03], [b + 0.205, 0.29, 0.18, 0.03], [b + 0.222, 0.276, 0.166, 0.03]], { cap: !planted });
      if (!planted) { m.style(L.paint, 0x2b6fae, 0.1).front(q - 0.13, b + 0.055, q + 0.05, b + 0.115, z + 0.1665); m.style(L.paint, 0xd9cfa0, 0.4).shade(0.95).box(q - 0.291, b + 0.176, z - 0.181, q + 0.291, b + 0.2, z + 0.1812, S.top | S.bottom); }
    }
    if (planted) {
      m.style(L.dirt, 0x4c3b2a).shade(0.7).top(c - 0.25, z - 0.14, c + 0.25, z + 0.14, y + 0.215);
      if (g) { const tint = random.pick(LEAF), kind = random.pick([SPRAY.stem, SPRAY.salad, SPRAY.strap]); for (let k = 0; k < 3; k++) { g.style(0, tint); g.tuft(kind, c - 0.17 + k * 0.17, y + 0.2, z, kind === SPRAY.salad ? 0.26 : 0.2, random.range(0.2, kind === SPRAY.stem ? 0.55 : 0.32), lod ? 2 : 3, random() * 3); } }
    }
  }
}

export function broomBucket(m, lod, x, z, y, random) {
  if (m.plain) return;
  bucket(m, x + 0.22, z + 0.1, y, random.pick([0x3f78b0, 0x8fa3a8, 0xc9423a, 0x4f8a5a]), lod);
  for (let i = 0; i < 2; i++) {
    const a = x - 0.12 - i * 0.16, lean = random.range(-0.08, 0.08);
    m.style(L.wood, i ? 0x3f8f6a : 0xc7a368).tube([a, y + 0.3, z + 0.12], [a + lean, y + 1.38, 0.03], 0.011, lod ? 3 : 5);
    if (i) { m.style(L.paint, 0x2f6fae).box(a - 0.13, y, z + 0.07, a + 0.13, y + 0.1, z + 0.14); m.style(L.paint, 0x2f6fae).tube([a, y + 0.08, z + 0.1], [a, y + 0.32, z + 0.12], 0.01, 4); } else { m.style(L.wood, 0xa88a52).shade(0.8).lathe(a, z + 0.13, [[0.09, y], [0.075, y + 0.16], [0.02, y + 0.36]], 7, false); }
  }
}

export function umbrellaStand(m, lod, x, z, y, random) {
  if (m.plain) return;
  m.style(L.paint, 0x5b5f62, 0.3).shade(0.8); m.box(x - 0.16, y, z - 0.12, x + 0.16, y + 0.03, z + 0.12);
  for (const e of [-0.15, 0.15]) for (const f of [-0.11, 0.11]) m.box(x + e - 0.008, y, z + f - 0.008, x + e + 0.008, y + 0.46, z + f + 0.008);
  m.box(x - 0.16, y + 0.45, z - 0.12, x + 0.16, y + 0.47, z - 0.1); m.box(x - 0.16, y + 0.45, z + 0.1, x + 0.16, y + 0.47, z + 0.12);
  const n = random.int(2, 4);
  for (let i = 0; i < n; i++) {
    const a = x - 0.1 + i * 0.07, b = a + random.range(-0.05, 0.05), tint = random.pick([0x23262b, 0xdfe7e8, 0x2f4468, 0x9b2f3a, 0xdfe7e8]);
    m.style(L.fabric, tint, 0.2).tube([a, y + 0.06, z], [b, y + 0.66, z - 0.04], 0.012, lod ? 4 : 6, 0.032);
    if (lod) continue;
    m.style(L.wood, 0x3a2f28).tube([b, y + 0.66, z - 0.04], [b + 0.01, y + 0.86, z - 0.05], 0.008, 4); m.tube([b + 0.01, y + 0.86, z - 0.05], [b + 0.05, y + 0.84, z - 0.05], 0.009, 4);
  }
}

// Bottles of water along the wall, said to keep cats away.
export function waterBottles(m, lod, x, z, y, random) {
  if (m.plain) return;
  const n = random.int(3, 6);
  for (let i = 0; i < n; i++) { const c = x + (i - (n - 1) / 2) * random.range(0.15, 0.2); m.style(L.paint, 0xaec4c9, 0.85).shade(0.9, 0.6).lathe(c, z + random.range(-0.03, 0.03), [[0.045, y], [0.047, y + 0.2], [0.016, y + 0.28], [0.016, y + 0.31]].slice(lod), lod ? 5 : 7); if (!lod) m.style(L.paint, 0xe8e8e4).cylinder(c, y + 0.3, z, 0.018, y + 0.325, 0.018, 6); }
}

export function hoseReel(m, lod, x, z, y, random) {
  const tint = random.pick([0x2f8f5a, 0x3a7fc0, 0x8f9a3c]);
  if (m.plain) { m.style(L.paint, tint).box(x - 0.2, y + 0.05, z - 0.12, x + 0.2, y + 0.45, z + 0.12, S.bottom | S.back); return; }
  m.push(x, y + 0.27, z, Math.PI / 2);
  if (lod) { // the coil, and the frame it hangs in
    m.style(L.paint, tint, 0.35).shade(0.9); for (const yaw of [0, Math.PI]) { m.push(0, 0, 0, yaw); drum(m, 0, 0, [[0.18, 0], [0.18, 0.1], [0.1, 0.09]], 11, false); m.style(L.paint, 0x3a3c3c).shade(0.5).plate(0, 0, 0.088, 0.1, 9); m.pop(); m.style(L.paint, tint, 0.35).shade(0.9); }
    m.style(L.paint, 0xd8dad4, 0.3); m.ring(0, 0, 0.12, 0.22, 0.014, 11, 3); m.pop();
    for (const e of [-0.12, 0.12]) { m.tube([x + e, y, z - 0.16], [x + e, y + 0.62, z - 0.03], 0.012, 3); m.tube([x + e, y, z + 0.16], [x + e, y + 0.27, z], 0.012, 3); } return;
  }
  m.style(L.paint, tint, 0.35); for (let i = 0; i < 4; i++) m.ring(0, 0, -0.08 + i * 0.05, 0.16 + (i % 2) * 0.012, 0.024, 22, 6);
  m.style(L.paint, 0xd8dad4, 0.3); for (const e of [-0.12, 0.12]) m.ring(0, 0, e, 0.22, 0.012, 22, 5);
  m.pop();
  m.style(L.paint, 0xd8dad4); for (const e of [-0.12, 0.12]) { m.tube([x + e, y, z - 0.16], [x + e, y + 0.62, z - 0.03], 0.012, 4); m.tube([x + e, y, z + 0.16], [x + e, y + 0.27, z], 0.012, 4); } m.tube([x - 0.12, y + 0.62, z - 0.03], [x + 0.12, y + 0.62, z - 0.03], 0.012, 4);
  m.style(L.paint, tint, 0.35).path([[x + 0.06, y + 0.12, z + 0.16], [x + 0.25, y + 0.02, z + 0.2], [x + 0.55, y + 0.02, z + 0.12], [x + 0.75, y + 0.03, 0.05]], 0.014, 5);
}

// Coiled rope and floats: this is a fishing town after all.
export function fishingGear(m, lod, x, z, y, random) {
  m.age = 0.6;
  for (let i = 0; i < 3; i++) { m.push(x - 0.3, y + 0.04 + i * 0.06, z).pitch(-Math.PI / 2); m.style(L.fabric, 0xb9a272).ring(0, 0, 0, 0.17 - i * 0.012, 0.032, lod ? 7 : 14, lod ? 2 : 5); m.pop(); }
  const n = lod ? 4 : 9;
  for (let i = 0; i < n; i++) { const a = i * 2.4, q = 0.085 * Math.sqrt(i) * 1.3; m.style(L.paint, random.pick([0xd8581e, 0xe0b030, 0x26282a, 0xd8581e]), 0.35).ball(x + 0.22 + Math.cos(a) * q, y + 0.1 + (i < 3 ? 0.13 : 0), z + Math.sin(a) * q * 0.7, 0.1, 0.1, 0.1, lod ? 5 : 14, lod ? 3 : 9); if (!lod && !m.thrift) { m.style(L.paint, 0x2b2c2d, 0.3); m.ring(x + 0.22 + Math.cos(a) * q, y + 0.1 + (i < 3 ? 0.13 : 0) + 0.104, z + Math.sin(a) * q * 0.7, 0.014, 0.006, 8, 4); } }
}

// Tall bed of brick or concrete with a clipped hedge or flowers in it.
export function planter(m, lod, x0, x1, z, y, random) {
  m.age = 0.7; m.style(random.chance(0.5) ? L.ceramic : L.concrete, random.pick([0x9a6048, 0xa9a69b, 0x8b7a68])).shade(0.95, 0.7).box(x0, y - 0.1, z - 0.16, x1, y + 0.34, z + 0.17, S.bottom);
  m.style(L.dirt, 0x4c3b2a).shade(0.6).top(x0 + 0.05, z - 0.11, x1 - 0.05, z + 0.12, y + 0.345);
  const tint = random.pick(LEAF), flower = random.chance(0.45) ? random.pick([0xe07a9a, 0xe9e6e0, 0xc83a4a, 0xe8b840]) : 0;
  for (let x = x0 + 0.24; x < x1 - 0.12; x += 0.4) shrub2(m, lod, x, y + 0.3, z, 0.25, random.range(0.36, 0.5), tint, random, flower);
}
function shrub2(m, lod, x, y, z, r, h, tint, random, flower) { if (m.leaves) leafBush(m, x, y, z, r, h, tint, random, { flower, share: 0.8 }); else shrub(m, x, y, z, r, h, tint, Math.max(1, lod), random); }

// Reed blind leaning in front of a window, or rolled up beside it.
export function reedBlind(m, lod, x, y, w, h) {
  m.age = 0.6; m.style(L.vboard, 0xc4a972).shade(0.95, 0.85);
  m.face([x - w / 2, y, 0.42], [x + w / 2, y, 0.42], [x + w / 2, y + h, 0.05], [x - w / 2, y + h, 0.05], 0, 0, h, w); m.shade(0.5).face([x + w / 2, y, 0.415], [x - w / 2, y, 0.415], [x - w / 2, y + h, 0.045], [x + w / 2, y + h, 0.045], 0, 0, h, w);
  if (!lod) { m.style(L.wood, 0x8a7040); for (const q of [0.06, 0.5, 0.94]) m.tube([x - w / 2, y + h * q, 0.425 - 0.37 * q], [x + w / 2, y + h * q, 0.425 - 0.37 * q], 0.01, 4); }
}

// Weeds along the joint of wall and paving, and out of cracks.
export function weeds(m, x0, x1, z, y, random, n = 5) {
  const g = leavesOf(m);
  if (!g) return;
  for (let i = 0; i < n; i++) { const tall = random.range(0.08, 0.26), x = random.range(x0, x1); g.style(0, random.pick([0x6f8b42, 0x5d7f3a, 0x8a8f4a, 0x4f6f34])); g.tuft(random.chance(0.75) ? SPRAY.strap : SPRAY.salad, x, y - 0.01, z + random.range(0, 0.05), tall * 1.2, tall, 2, random() * 3); }
}

// Where the service cable lands: bracket with insulator, drip loop, conduit, meter.
export function serviceHead(m, lod, y, foot, bare = false) {
  m.age = 0.4;
  if (lod) {
    if (!bare) { m.style(L.ceramic, 0xf0ede2, 0.7).tube([0, y - 0.05, 0.2], [0, y + 0.05, 0.2], 0.033, 4); m.style(L.paint, 0x8d9294).tube([0, y, 0.01], [0, y + 0.02, 0.2], 0.012, 3); m.style(L.paint, 0x1d1f21).tube([0, y, 0.22], [0.03, y - 0.26, 0.2], 0.012, 3); m.tube([0.03, y - 0.26, 0.2], [0.06, y - 0.34, 0.03], 0.012, 3); }
    m.style(L.paint, 0xb9b8ae, 0.1).shade(0.85).tube([0.06, foot + 0.34, 0.052], [0.06, y - 0.32, 0.052], 0.018, 3); m.push(-0.07, 0, 0); meterBox(m, 0, foot, lod); m.pop(); return;
  }
  if (!bare) {
  m.style(L.paint, 0x8d9294, 0.3).box(-0.03, y - 0.12, 0, 0.03, y + 0.12, 0.012); m.tube([0, y, 0.01], [0, y + 0.02, 0.2], 0.012, 5);
  m.style(L.ceramic, 0xf0ede2, 0.7).lathe(0, 0.2, [[0.02, y - 0.05], [0.038, y - 0.03], [0.024, y], [0.036, y + 0.03], [0.016, y + 0.05]], 7);
  m.style(L.paint, 0x1d1f21, 0.2).path([[0, y, 0.22], [0.02, y - 0.16, 0.24], [0.05, y - 0.26, 0.16], [0.06, y - 0.2, 0.05], [0.06, y - 0.34, 0.03]], 0.011, 5);
  }
  m.style(L.paint, 0xb9b8ae, 0.1).shade(0.85); m.tube([0.06, y - 0.32, 0.052], [0.06, foot + 0.34, 0.052], 0.016, 8); for (let q = foot + 0.8; q < y - 0.6; q += 1.1) m.box(0.025, q, 0, 0.095, q + 0.025, 0.071, S.back);
  m.push(0.06 - 0.13, 0, 0); meterBox(m, 0, foot); m.pop();
}
