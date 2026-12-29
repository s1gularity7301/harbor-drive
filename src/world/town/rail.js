// A single-track branch line: it ends at a small halt on the land side, crosses the road
// between harbour and village and runs on along the shore behind the houses.
//
// Frame of the straight part: z along the rails (towards the sea, 0 in the middle of the
// road), x across them, towards the hill. On the road everything is flush.
import { L, S } from './mesher.js';
import { rects } from './signs.js';
import { bar, drum, loft, soft } from '../props/shapes.js';
import { rng } from '../../core/math.js';
import * as street from '../props/street.js';
import { shrub } from '../props/clutter.js';

// Between the end of the sea railing (s 786) and the first house of the village (s 800).
const AT = 786.3, ANGLE = 1.083, BEND = 30, HEAD = -37, TURN = 19, FLAT = 8.7, END = 905;
const GAUGE = 0.5335 + 0.032;
const CREAM = 0xe2dcc6, RED = 0xb0432c, STEEL = 0xb4b2ab, RUST = 0x5b3f2e;
const smooth = (t) => { const q = Math.max(0, Math.min(1, t)); return q * q * (3 - 2 * q); };

// Cross-section of the car body, sill to ridge, right-hand half.
const SECTION = [[1.31, 0.86], [1.36, 1.02], [1.36, 1.74], [1.36, 2.74], [1.30, 2.98], [1.10, 3.22], [0.66, 3.41], [0, 3.48]];
const HALF = 7.8;

function glazing(m, a, b, c, d) { m.style(L.paint, 0x1d262b, 0.94).shade(0.9).face(a, b, c, d); }

export function railcar(m, lod) {
  const flank = (s, z0, y0, z1, y1, x) => (s > 0 ? m.right(z0, y0, z1, y1, x) : m.left(z0, y0, z1, y1, -x));
  m.age = 0.35;
  if (m.plain) {
    for (const s of [1, -1]) { m.push(0, 0, 0, (s * Math.PI) / 2); m.shade(1, 0.8).decal('trainSide', -HALF, 0.45, HALF, 3.0, 1.36); m.pop(); m.push(0, 0, 0, s > 0 ? 0 : Math.PI); m.decal('trainFront', -1.36, 0.45, 1.36, 3.1, HALF); m.pop(); }
    m.style(L.paint, 0x8d9190).shade(1);
    for (const s of [1, -1]) { m.face([s * 1.38, 2.95, s * HALF], [s * 1.38, 2.95, -s * HALF], [s * 0.62, 3.42, -s * HALF], [s * 0.62, 3.42, s * HALF]); m.push(0, 0, 0, s > 0 ? 0 : Math.PI).face([-1.38, 2.95, HALF], [1.38, 2.95, HALF], [0.62, 3.42, HALF], [-0.62, 3.42, HALF]); m.pop(); }
    m.top(-0.64, -HALF, 0.64, HALF, 3.42);
    return;
  }
  // Skin: strips along the car, slightly drawn in at both ends.
  const rows = [[-HALF, 0.93], [-HALF + 0.12, 0.985], [-HALF + 0.35, 1], [HALF - 0.35, 1], [HALF - 0.12, 0.985], [HALF, 0.93]];
  for (let j = 0; j + 1 < SECTION.length; j++) {
    const [ax, ay] = SECTION[j], [bx, by] = SECTION[j + 1], low = ay < 1.7, roof = ay > 2.9;
    m.style(L.paint, roof ? 0x8b8f8d : low ? RED : CREAM, roof ? 0.12 : 0.55).shade(j ? 1 : 0.6);
    const p = SECTION[Math.max(0, j - 1)], q = SECTION[Math.min(SECTION.length - 1, j + 2)], na = [by - (j ? p[1] : ay), (j ? p[0] : ax) - bx], nb = [q[1] - ay, ax - q[0]];
    if (!j || j === 1 || j === 2) { na[0] = nb[0] = 1; na[1] = nb[1] = 0; }
    for (const s of [1, -1]) for (let i = 0; i + 1 < rows.length; i++) {
      const [z0, k0] = rows[i], [z1, k1] = rows[i + 1], at = m.count;
      m.vertex(s * ax * k0, ay, z0, s * na[0], na[1], (k0 - k1) * 2, z0, ay); m.vertex(s * ax * k1, ay, z1, s * na[0], na[1], (k0 - k1) * 2, z1, ay);
      m.vertex(s * bx * k1, by, z1, s * nb[0], nb[1], (k0 - k1) * 2, z1, by); m.vertex(s * bx * k0, by, z0, s * nb[0], nb[1], (k0 - k1) * 2, z0, by);
      if (s > 0) { m.tri(at, at + 2, at + 1); m.tri(at, at + 3, at + 2); } else { m.tri(at, at + 1, at + 2); m.tri(at, at + 2, at + 3); }
    }
  }
  for (const e of [1, -1]) {
    m.push(0, 0, 0, e > 0 ? 0 : Math.PI);
    const x = (v) => v * 0.93;
    m.style(L.paint, RED, 0.5).shade(1, 0.8).face([x(-1.31), 0.86, HALF], [x(1.31), 0.86, HALF], [x(1.36), 1.74, HALF], [x(-1.36), 1.74, HALF]);
    m.style(L.paint, CREAM, 0.5).shade(1);
    const arc = SECTION.slice(2).map(([a, y]) => [x(a), y]).concat(SECTION.slice(2, -1).reverse().map(([a, y]) => [-x(a), y])), c = m.vertex(0, 2.3, HALF, 0, 0, 1, 0, 0), first = m.count;
    for (const [a, y] of arc) m.vertex(a, y, HALF, 0, 0, 1, a, y);
    for (let i = 0; i < arc.length; i++) m.tri(c, first + i, first + ((i + 1) % arc.length));
    // Two cab windows and the gangway door between them, destination above.
    for (const s of [-1, 1]) glazing(m, [s * 0.77 - 0.38, 1.98, HALF + 0.02], [s * 0.77 + 0.38, 1.98, HALF + 0.02], [s * 0.77 + 0.36, 2.72, HALF + 0.012], [s * 0.77 - 0.36, 2.72, HALF + 0.012]);
    m.style(L.paint, 0xc9c2aa, 0.4).box(-0.33, 0.95, HALF - 0.02, 0.33, 2.8, HALF + 0.035, S.back | S.bottom);
    glazing(m, [-0.24, 1.98, HALF + 0.04], [0.24, 1.98, HALF + 0.04], [0.24, 2.68, HALF + 0.04], [-0.24, 2.68, HALF + 0.04]);
    m.picture(rects.rcTo, -0.46, 2.88, 0.46, 3.09, HALF + 0.03, 0.5);
    if (!lod) {
      m.style(L.paint, 0x24272a, 0.2);
      for (const s of [-1, 1]) { const a = s * 0.77 - 0.41, b = s * 0.77 + 0.41; m.box(a, 1.94, HALF, b, 1.98, HALF + 0.03, S.back); m.box(a, 2.72, HALF, b, 2.76, HALF + 0.03, S.back); m.box(a, 1.98, HALF, a + 0.03, 2.72, HALF + 0.03, S.back); m.box(b - 0.03, 1.98, HALF, b, 2.72, HALF + 0.03, S.back); m.tube([s * 0.77 - 0.2, 1.95, HALF + 0.05], [s * 0.77 + 0.02, 2.5, HALF + 0.04], 0.008, 4); }
    }
    for (const s of [-1, 1]) {
      m.push(s * 0.92, 1.42, HALF);
      m.style(L.paint, 0x8f9493, 0.7); if (lod) m.plate(0, 0, 0.02, 0.15, 10);
      if (!lod) m.ring(0, 0, 0.03, 0.125, 0.022, 14, 5);
      m.style(L.plaster, 0xfff3d2, 0.8, 0.7).plate(0, 0, 0.032, 0.115, lod ? 8 : 14);
      m.style(L.paint, 0x7d1712, 0.8).box(-0.09, -0.36, 0, 0.09, -0.22, 0.03, S.back);
      m.pop();
      m.style(L.paint, 0xd8d5ca, 0.4); m.tube([s * 0.40, 1.2, HALF + 0.05], [s * 0.40, 1.95, HALF + 0.05], 0.014, lod ? 3 : 5);
    }
    // Coupler, hoses, guard before the wheels.
    m.style(L.paint, 0x2c2c2b).shade(0.7).box(-0.16, 0.66, HALF - 0.1, 0.16, 0.98, HALF + 0.42, S.back); m.box(-1.05, 0.2, HALF - 0.35, 1.05, 0.62, HALF - 0.25, S.back);
    m.box(-1.22, 0.62, HALF - 0.4, 1.22, 0.86, HALF - 0.05, S.back);
    if (!lod) for (const s of [-1, 1]) m.path([[s * 0.4, 0.85, HALF], [s * 0.42, 0.55, HALF + 0.12], [s * 0.30, 0.45, HALF + 0.05]], 0.022, 5);
    m.pop();
  }
  for (const s of [1, -1]) {
    // Folding doors at both ends, seven windows between, each in its own frame.
    for (const z of [-6.25, 6.25]) {
      m.style(L.paint, 0x8d3322, 0.4).shade(0.7); flank(s, z - 0.48, 0.98, z + 0.48, 2.82, 1.363);
      m.style(L.paint, 0x2a2d2f).shade(0.6); flank(s, z - 0.012, 0.98, z + 0.012, 2.82, 1.366);
      m.style(L.paint, 0x1d262b, 0.94).shade(0.8); for (const q of [-0.24, 0.24]) flank(s, z + q - 0.17, 1.75, z + q + 0.17, 2.65, 1.367);
      if (!lod) { m.style(L.paint, 0xd8d5ca, 0.4).shade(0.9); for (const q of [-0.6, 0.6]) m.tube([s * 1.39, 1.25, z + q], [s * 1.39, 2.2, z + q], 0.014, 5); m.style(L.paint, 0x3a3c3d).shade(0.5); m.box(s > 0 ? 1.30 : -1.45, 0.74, z - 0.45, s > 0 ? 1.45 : -1.30, 0.78, z + 0.45); }
    }
    for (let i = 0; i < 7; i++) {
      const z = -4.65 + i * 1.55, out = 1.363;
      m.style(L.paint, 0x1d262b, 0.94).shade(0.85); flank(s, z - 0.6, 1.82, z + 0.6, 2.62, out);
      m.style(L.paint, 0xb9bdbb, 0.5).shade(0.95);
      if (lod) { flank(s, z - 0.6, 2.2, z + 0.6, 2.24, out + 0.003); continue; }
      const a = s > 0 ? 1.355 : -1.385, b = s > 0 ? 1.385 : -1.355, side = s > 0 ? S.left : S.right;
      m.box(a, 1.78, z - 0.64, b, 1.82, z + 0.64, side); m.box(a, 2.62, z - 0.64, b, 2.66, z + 0.64, side); m.box(a, 2.2, z - 0.6, b, 2.235, z + 0.6, side | S.front | S.back);
      for (const q of [-0.62, 0.62]) m.box(a, 1.82, z + q - 0.02, b, 2.62, z + q + 0.02, side | S.top | S.bottom);
      // Blinds and seat backs behind the glass.
      m.style(L.fabric, 0x4a5f78).shade(0.45); for (const q of [-0.42, 0.42]) flank(s, z + q - 0.13, 1.82, z + q + 0.13, 2.02, out + 0.001);
      if ((i * 7 + (s > 0 ? 3 : 0)) % 4 === 1) { m.style(L.fabric, 0xb7ab8a).shade(0.6); flank(s, z - 0.6, 2.3, z + 0.6, 2.62, out + 0.001); }
    }
    m.style(L.paint, 0xefe9d6, 0.5).shade(1); flank(s, -HALF + 0.4, 1.70, HALF - 0.4, 1.76, 1.364);
    m.push(0, 0, 0, (s * Math.PI) / 2); m.picture(rects.rcNo, -0.55, 1.22, 0.55, 1.5, 1.366); m.pop();
  }
  // Running gear, tanks and engine under the floor, vents on the roof.
  for (const z of [-5.1, 5.1]) {
    m.style(L.paint, 0x2f2b27).shade(0.55);
    for (const s of [-1, 1]) {
      m.box(s * 0.82 - 0.06, 0.38, z - 1.25, s * 0.82 + 0.06, 0.62, z + 1.25);
      if (!lod) { m.box(s * 0.84 - 0.09, 0.22, z - 0.28, s * 0.84 + 0.09, 0.38, z + 0.28); for (const q of [-0.95, 0.95]) { m.box(s * 0.86 - 0.1, 0.28, z + q - 0.14, s * 0.86 + 0.1, 0.52, z + q + 0.14); } }
      for (const q of [-0.95, 0.95]) { m.push(s * 0.60, 0.42, z + q, (s * Math.PI) / 2); m.style(L.paint, 0x5e5148).shade(0.6).plate(0, 0, 0.06, 0.42, lod ? 8 : 16); if (!lod) { m.ring(0, 0, 0.03, 0.40, 0.05, 16, 4); m.style(L.paint, 0x26221f).plate(0, 0, 0.09, 0.12, 8); } m.style(L.paint, 0x2f2b27).shade(0.55); m.pop(); }
    }
    m.box(-0.8, 0.42, z - 0.3, 0.8, 0.72, z + 0.3);
  }
  m.style(L.paint, 0x33312e).shade(0.55);
  for (const [z0, z1, s] of [[-3.2, -1.6, 1], [-1.2, 0.6, 1], [1.2, 3.2, 1], [-3.0, -0.8, -1], [-0.2, 1.6, -1], [2.2, 3.3, -1]]) m.box(s > 0 ? 0.35 : -1.2, 0.34, z0, s > 0 ? 1.2 : -0.35, 0.86, z1, S.top);
  m.style(L.paint, 0x7f8583, 0.2).shade(1, 0.8);
  for (const z of [-4.6, -1.6, 1.6, 4.6]) if (lod) m.box(-0.34, 3.4, z - 0.34, 0.34, 3.62, z + 0.34, S.bottom); else { m.lathe(0, z, [[0.3, 3.42], [0.36, 3.52], [0.36, 3.58], [0.2, 3.64]], 14); }
  m.box(-0.75, 3.3, -0.75, 0.75, 3.66, 0.75, S.bottom);
}

// Barrier machine with its arm up. +z towards the road.
function barrier(m, lod) {
  m.age = 0.5;
  m.style(L.concrete, 0xaaa69a).box(-0.4, -0.3, -0.35, 0.4, 0.14, 0.35, S.bottom);
  m.style(L.paint, 0xe0b52a, 0.4).shade(1, 0.75).box(-0.22, 0.14, -0.2, 0.22, 1.12, 0.2, S.bottom);
  m.style(L.paint, 0x1e1f21, 0.3).box(-0.23, 0.62, -0.21, 0.23, 0.78, 0.21, S.bottom | S.top);
  if (!lod) { m.style(L.paint, 0x75797a, 0.4); m.push(0.24, 0.95, 0, Math.PI / 2).plate(0, 0, 0.03, 0.11, 10); m.pop(); m.box(0.2, 0.88, -0.5, 0.27, 1.02, 0.06); m.style(L.paint, 0x2b2c2e).box(0.17, 0.72, -0.72, 0.30, 1.14, -0.44); }
  const n = 9, tall = 5.6, p = (t) => [0.24, 0.95 + tall * t, 0.05 + 0.42 * t];
  if (m.plain) { m.style(L.paint, 0xe0b52a).shade(1).tube(p(0), p(1), 0.05, 3); m.style(L.paint, 0x1e1f21); for (let i = 1; i < n; i += 2) m.tube(p(i / n), p((i + 1) / n), 0.055, 3); return; }
  for (let i = 0; i < n; i++) { m.style(L.paint, i % 2 ? 0x1e1f21 : 0xe8c02c, 0.4).shade(1).tube(p(i / n), p((i + 1) / n), 0.045 - 0.018 * (i / n), lod ? 4 : 8, 0.045 - 0.018 * ((i + 1) / n)); }
}

// Warning mast: crossed boards, two lamps, bell. Faces +z and away.
function mast(m, lod) {
  m.age = 0.45;
  m.style(L.concrete, 0xaaa69a).box(-0.25, -0.3, -0.25, 0.25, 0.1, 0.25, S.bottom);
  const n = 8; for (let i = 0; i < n; i++) m.style(L.paint, i % 2 ? 0x1e1f21 : 0xe8c02c, 0.4).shade(1).cylinder(0, 0.1 + i * 0.44, 0, 0.06, 0.1 + (i + 1) * 0.44, 0.06, lod ? 6 : 12, i === n - 1);
  for (const f of [0, 1]) {
    m.push(0, 0, 0, f * Math.PI);
    for (const s of [-1, 1]) { m.push(0, 3.1, 0.085 + (s > 0 ? 0.02 : 0)).roll(s * 0.62); m.style(L.paint, 0xe8c02c, 0.35).box(-0.62, -0.085, 0, 0.62, 0.085, 0.018, S.back); m.style(L.paint, 0x1e1f21, 0.35); for (const q of [-0.62, -0.17, 0.35]) m.box(q, -0.085, 0.004, q + 0.27, 0.085, 0.022, S.back | S.left | S.right); m.pop(); }
    m.style(L.paint, 0x75797a, 0.3).box(-0.5, 2.36, -0.03, 0.5, 2.42, 0.03);
    for (const s of [-1, 1]) {
      m.push(s * 0.4, 2.39, 0.06);
      m.style(L.paint, 0x17181a, 0.2).shade(0.8).plate(0, 0, 0.0, 0.2, lod ? 10 : 20);
      m.style(L.plaster, 0x8c1c14, 0.85, 0.12).shade(0.9); if (lod) m.plate(0, 0, 0.02, 0.11, 8); else m.ball(0, 0, 0.0, 0.115, 0.115, 0.05, 16, 6);
      if (!lod) { m.style(L.paint, 0x17181a).shade(0.6); const k = 8, r = 0.135; for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI, b = ((i + 1) / k) * Math.PI, A = [Math.cos(a) * r, Math.sin(a) * r], B = [Math.cos(b) * r, Math.sin(b) * r]; m.face([A[0], A[1], 0], [A[0], A[1], 0.2], [B[0], B[1], 0.2], [B[0], B[1], 0]); m.face([B[0], B[1], 0], [B[0], B[1], 0.2], [A[0], A[1], 0.2], [A[0], A[1], 0]); } }
      m.pop();
    }
    if (!lod) { m.style(L.paint, 0x17181a, 0.2).box(-0.3, 1.86, 0.06, 0.3, 2.06, 0.12, S.back); m.style(L.plaster, 0x4a1410, 0.6); for (const s of [-1, 1]) m.triangle([s * 0.24, 1.96, 0.125], [s * 0.08, s > 0 ? 2.02 : 1.90, 0.125], [s * 0.08, s > 0 ? 1.90 : 2.02, 0.125]); }
    m.pop();
  }
  if (!lod) { m.style(L.paint, 0x8f9594, 0.4).lathe(0, 0, [[0.06, 3.62], [0.17, 3.66], [0.12, 3.78], [0.03, 3.82]], 14); m.style(L.paint, 0xb9bdbb, 0.3).box(-0.16, 0.9, -0.26, 0.16, 1.45, -0.07); }
}

export function layRail(town, { world, track, placement, loose, overlay, parked }) {
  const { h, cellAt, both, beside } = town, P = {}, random = rng(4417);
  const mid = track.sample(AT, P), T = [mid.tangent.x, mid.tangent.z], R = [mid.right.x, mid.right.z], O = [mid.pos.x, mid.pos.z], base = mid.pos.y;
  const cs = Math.cos(ANGLE), sn = Math.sin(ANGLE), u = [T[0] * cs + R[0] * sn, T[1] * cs + R[1] * sn], yaw = Math.atan2(u[0], u[1]);
  const local = (x, z) => [O[0] + Math.cos(yaw) * x + Math.sin(yaw) * z, O[1] - Math.sin(yaw) * x + Math.cos(yaw) * z];

  // ---- the line itself: straight, one bend, then beside the road ------------------
  const line = [];
  for (let z = HEAD; z < TURN; z += 1.5) line.push([...local(0, z), z]);
  let z = TURN, out = null;
  for (let a = 0; a < 1.3; a += 0.04, z += 0.04 * BEND) {
    const [x, y] = local(BEND * (1 - Math.cos(a)), TURN + BEND * Math.sin(a)), at = track.project({ x, y: base, z: y }, 796 + a * 26), q = track.sample(at.s, P), head = yaw + a;
    line.push([x, y, z]);
    out = { s: at.s, b: -at.lateral };
    if (Math.sin(head) * q.right.x + Math.cos(head) * q.right.z < 0.02) break;
  }
  for (let s = out.s + 1.5; s <= END; s += 1.5, z += 1.5) { const q = track.sample(s, P); line.push([q.pos.x + q.right.x * out.b, q.pos.z + q.right.z * out.b, z]); }

  // Height of the rail tops: level both sides, down to the road between.
  const land = h(...local(0, -22)) + 0.34, shore = base + 0.36;
  const road = (x, zz) => { const [a, b] = local(x, zz), g = world.ground(a, b, base + 0.4, { normal: { x: 0, y: 0, z: 0, set() { return this; }, normalize() { return this; } } }); return g.height; };
  const flush = (x, zz) => { // paving of the crossing, with a ramp over the kerb
    const b = zz * sn - x * cs, y = road(x, zz) + 0.010;
    if (b > -4.6) return y;
    return Math.max(y, road((-4.6 - b) * cs + x, zz + (-4.6 - b) * sn) + 0.17 * smooth((-4.6 - b) / 1.6) - 0.02);
  };
  const edge = [flush(0, -FLAT) + 0.004, flush(0, FLAT) + 0.004];
  const top = (zz) => (zz < 0 ? edge[0] + (land - edge[0]) * smooth((-zz - FLAT) / 9) : edge[1] + (shore - edge[1]) * smooth((zz - FLAT) / 8));
  const pts = line.map(([x, y, zz], i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], k = Math.hypot(dx, dz);
    return { x, z: y, along: zz, y: Math.abs(zz) < FLAT ? 0 : top(zz), nx: dz / k, nz: -dx / k };
  });

  // Ballast, sleepers and rails, everywhere but on the road.
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1], b = pts[i];
    if (Math.abs(a.along) < FLAT && Math.abs(b.along) < FLAT) continue;
    // Cut the piece that reaches into the crossing at its edge.
    const cut = (p, q) => { const e = Math.sign(q.along) * FLAT, t = (e - q.along) / (p.along - q.along); return { ...q, x: q.x + (p.x - q.x) * t, z: q.z + (p.z - q.z) * t, along: e, y: top(e) }; };
    if (Math.abs(a.along) < FLAT) a = cut(a, b); else if (Math.abs(b.along) < FLAT) b = cut(b, a);
    const cell = cellAt((a.x + b.x) / 2, (a.z + b.z) / 2);
    const at = (p, x, y) => [p.x + p.nx * x, y, p.z + p.nz * x];
    both(cell, (m, lod) => {
      m.uo = m.vo = 0; m.age = 0.6;
      const lap = Math.floor(a.along / 26) * 26; // whole repeats of the ballast
      const strip = (x0, dy0, x1, dy1, u0, u1) => {
        const y = (p, x, d) => (d === null ? Math.min(h(p.x + p.nx * x, p.z + p.nz * x) - 0.06, p.y - 0.2) : p.y + d);
        const A = at(a, x0, y(a, x0, dy0)), B = at(a, x1, y(a, x1, dy1)), C = at(b, x1, y(b, x1, dy1)), D = at(b, x0, y(b, x0, dy0));
        m.face(B, A, D, C, u1, a.along - lap, u0, b.along - lap);
      };
      const foot = (p, s) => Math.max(0.3, p.y - 0.17 - h(p.x + p.nx * s * 2, p.z + p.nz * s * 2)) * 1.25 + 1.3;
      const wide = [Math.max(foot(a, -1), foot(b, -1)), Math.max(foot(a, 1), foot(b, 1))];
      m.style(L.dirt, 0x9c958b).shade(0.95);
      strip(-1.3, -0.15, 1.3, -0.15, 0, 2.6); m.shade(0.85); strip(-wide[0], null, -1.3, -0.15, 0, wide[0] - 1.3); strip(1.3, -0.15, wide[1], null, 0, wide[1] - 1.3);
      for (const s of [-1, 1]) {
        const x = s * GAUGE;
        if (lod < 2) { m.style(L.paint, RUST, 0.1).shade(0.7); strip(x - 0.034, -0.14, x - 0.033, 0, 0, 0.14); strip(x + 0.033, 0, x + 0.034, -0.14, 0, 0.14); }
        m.style(L.paint, STEEL, 0.62).shade(1); const q = lod > 1 ? 0.05 : 0.033; strip(x - q, lod > 1 ? 0.03 : 0, x + q, lod > 1 ? 0.03 : 0, 0, 0.07);
      }
      if (lod) return;
      const n = Math.max(1, Math.round((b.along - a.along) / 0.75));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; m.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 0.17, a.z + (b.z - a.z) * t, Math.atan2(-a.nz, a.nx)); m.style(L.wood, random.pick([0x6b5a49, 0x5c4e41, 0x77675a])).shade(0.9, 0.6); soft(m, -0.98, -0.02, -0.1, 0.98, 0.045, 0.1, 0.01, { skip: S.bottom, turn: true }); m.style(L.paint, RUST, 0.15).shade(0.8); for (const s of [-1, 1]) { m.box(s * GAUGE - 0.12, 0.045, -0.075, s * GAUGE + 0.12, 0.056, 0.075, S.bottom); for (const [x, q] of [[-0.085, 0.045], [0.085, -0.045]]) m.box(s * GAUGE + x - 0.014, 0.056, q - 0.014, s * GAUGE + x + 0.014, 0.076, q + 0.014, S.bottom); } m.pop(); } // plate and spikes under each rail
    });
    if (i % 2 === 0 || i === pts.length - 1) placement.claim({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hx: 2.3, hz: 2.4, yaw: Math.atan2(b.x - a.x, b.z - a.z), kind: 'rail' });
  }

  // ---- crossing: asphalt and slabs level with the road, rails let into them ----------
  const m = overlay;
  m.push(O[0], 0, O[1], yaw); m.age = 0.4;
  const sheet = (x0, x1, layer, tint, gloss, lift, ao = 0.95) => {
    m.style(layer, tint, gloss).shade(ao);
    const n = Math.ceil((2 * FLAT) / 0.55);
    for (let i = 0; i < n; i++) {
      const a = -FLAT + (2 * FLAT * i) / n, b = -FLAT + (2 * FLAT * (i + 1)) / n, at = m.count;
      for (const [x, q] of [[x0, b], [x1, b], [x1, a], [x0, a]]) m.vertex(x, flush(x, q) + lift, q, 0, 1, 0, x, -q);
      m.quad(at, at + 1, at + 2, at + 3);
    }
  };
  for (const [a, b] of [[-1.75, -0.66], [0.66, 1.75]]) sheet(a, b, L.asphalt, 0x63625f, 0, 0);
  sheet(-0.66, 0.66, L.asphalt, 0x3d3c3b, 0, 0, 0.6);
  sheet(-0.42, 0.42, L.slab, 0x9b978d, 0, 0.004);
  for (const s of [-1, 1]) { sheet(s * 0.72 - 0.05, s * 0.72 + 0.05, L.slab, 0x9b978d, 0, 0.003); sheet(s * GAUGE - 0.034, s * GAUGE + 0.034, L.paint, STEEL, 0.7, 0.005); }
  m.pop();

  // ---- gear beside the road -------------------------------------------------------
  const claim = (x, y, hx, hz, turn, kind) => placement.claim({ x, z: y, hx, hz, yaw: turn, kind });
  const box = (x, y, hx, hz, turn, y0, y1, kind = 'wall') => world.colliders.add({ cx: x, cy: (y0 + y1) / 2, cz: y, hx, hy: (y1 - y0) / 2, hz, yaw: turn, kind, dynamic: false });
  const stand = (x, y, turn, draw, rise = 0.02) => { const cell = cellAt(x, y), g = h(x, y) + rise; both(cell, (q, lod) => { q.push(x, g, y, turn); draw(q, lod); q.pop(); }); return cell; };
  const reach = (6.9 * cs) / sn, clear = 2.55 / sn;
  for (const [side, s, k] of [['L', AT - reach - clear, -1], ['R', AT + reach + clear, 1]]) {
    const f = beside(s, side, 1.35), g = beside(s + k * 1.35, side, 1.1), y = h(f.x, f.z);
    const cell = stand(f.x, f.z, f.yaw, barrier); stand(g.x, g.z, g.tangentYaw + (side === 'L' ? Math.PI : 0), mast);
    cell.proxy.push(f.x, y, f.z, f.yaw); cell.proxy.box(-0.22, 0, -0.2, 0.22, 1.1, 0.2, 8); cell.proxy.box(0.2, 1, 0.05, 0.29, 6.4, 0.4); cell.proxy.pop();
    cell.proxy.push(g.x, y, g.z, g.tangentYaw); cell.proxy.box(-0.07, 0, -0.07, 0.07, 3.7, 0.07); cell.proxy.box(-0.6, 2.7, -0.1, 0.6, 3.5, 0.1); cell.proxy.pop();
    box(f.x, f.z, 0.24, 0.24, f.yaw, y, y + 3, 'pole'); box(g.x, g.z, 0.1, 0.1, 0, y, y + 3.6, 'pole');
    claim(f.x, f.z, 1, 1, 0, 'pole'); claim(g.x, g.z, 0.8, 0.8, 0, 'pole'); loose.clear(f.x, f.z, 1.2); loose.clear(g.x, g.z, 1.0);
    const far = beside(s + k * 58, side, 0.8);
    stand(far.x, far.z, far.tangentYaw + (side === 'L' ? Math.PI : 0), (q, lod) => street.roadSign(q, lod, { skin: 'rsRail', size: 0.8, h: 2.1, shape: 'plate' }));
    box(far.x, far.z, 0.06, 0.06, 0, h(far.x, far.z), h(far.x, far.z) + 2.8, 'pole'); claim(far.x, far.z, 0.5, 0.5, 0, 'pole');
  }
  town.keep.push({ side: 'L', s: AT - reach, width: 13 }, { side: 'R', s: AT + reach, width: 13 });

  // ---- halt: platform with a shelter on the hill side, the railcar waiting ------------
  const Z0 = -34, Z1 = -14, X0 = 1.62, X1 = 4.5, floor = 0.92, centre = local(3, (Z0 + Z1) / 2), cell = cellAt(...centre), ground = land - 0.34;
  const inPlace = (x, y, zz, turn, draw) => both(cell, (q, lod) => { q.push(O[0], land, O[1], yaw).move(x, y, zz, turn); draw(q, lod); q.pop(); });
  inPlace(0, 0, 0, 0, (q, lod) => {
    q.age = 0.7;
    q.style(L.concrete, 0xb0aca1).shade(0.95, 0.7).box(X0, -0.9, Z0, X1, floor, Z1, S.bottom | S.top);
    q.style(L.slab, 0xaca89d).shade(0.97).top(X0, Z0, X1, Z1, floor);
    q.style(L.concrete, 0xc3bfb3).shade(1);
    if (lod) q.box(X0 - 0.12, floor - 0.16, Z0, X0 + 0.35, floor + 0.012, Z1, S.right);
    else { const n = Math.round((Z1 - Z0) / 1.5), { uo } = q; for (let k = 0; k < n; k++) { q.uo = k * 0.6; soft(q, X0 - 0.12, floor - 0.16, Z0 + ((Z1 - Z0) * k) / n + 0.004, X0 + 0.35, floor + 0.012, Z0 + ((Z1 - Z0) * (k + 1)) / n - 0.004, 0.014); } q.uo = uo; } // coping stones
    q.style(L.paint, 0xd9ab2b, 0.1).shade(0.95).top(X0 + 0.75, Z0 + 0.4, X0 + 1.05, Z1 - 0.4, floor + (lod ? 0.035 : 0.012));
    if (!lod) { q.shade(1, 0.75); for (let k = Z0 + 0.42; k < Z1 - 0.65; k += 0.3) for (let i = 0; i < 4; i++) { const x = X0 + 0.795 + i * 0.07; q.push(x, floor + 0.012, k + 0.14).extrude([[-0.128, 0], [0.128, 0], [0.12, 0.006], [-0.12, 0.006]], -0.014, 0.014); q.pop(); } } // raised bars to feel underfoot
    // Ramp down to the road.
    q.style(L.slab, 0xa39f94).shade(0.95).face([X0 + 0.5, -0.3, Z1 + 5.2], [X1 - 0.5, -0.3, Z1 + 5.2], [X1 - 0.5, floor, Z1], [X0 + 0.5, floor, Z1], 0, 0, 1.9, 5.4);
    q.style(L.concrete, 0xa9a59a).shade(0.85); for (const x of [X0 + 0.5, X1 - 0.5]) { q.triangle([x, -0.7, Z1], [x, floor, Z1], [x, -0.3, Z1 + 5.2]); q.triangle([x, -0.7, Z1], [x, -0.3, Z1 + 5.2], [x, floor, Z1]); }
    // Rail fence along the back, white once.
    q.style(L.paint, 0xd9d8cf, 0.25).shade(0.95);
    for (const y of [0.45, 0.95]) for (const [a, b] of [[Z0, -26.2], [-21.8, Z1]]) { q.tube([X1 - 0.08, floor + y, a], [X1 - 0.08, floor + y, b], 0.03, lod ? 3 : 12); if (!lod) for (const e of [a, b]) q.ball(X1 - 0.08, floor + y, e, 0.03, 0.03, 0.03, 12, 6); }
    for (let k = Z0 + 0.1; k <= Z1; k += lod > 1 ? 4.98 : 1.66) if (k < -26.1 || k > -21.9) { if (lod) q.box(X1 - 0.12, floor, k - 0.04, X1 - 0.04, floor + 1.0, k + 0.04, S.bottom); else { soft(q, X1 - 0.12, floor, k - 0.04, X1 - 0.04, floor + 1.03, k + 0.04, 0.009, { skip: S.bottom }); q.box(X1 - 0.16, floor, k - 0.08, X1, floor + 0.012, k + 0.08, S.bottom); } }
    // Name board, both sides.
    q.push(X1 - 0.35, floor, -18.4, -Math.PI / 2);
    q.style(L.wood, 0x6d5a48).shade(0.9, 0.75); for (const x of [-0.8, 0.8]) { if (lod) q.box(x - 0.05, 0, -0.1, x + 0.05, 2.05, 0, S.bottom); else { loft(q, x, -0.05, [[0.02, 0.05, 0.05, 0.007], [2.03, 0.05, 0.05, 0.007], [2.06, 0.035, 0.035, 0.007]]); q.style(L.concrete, 0x9b978c).shade(0.85); soft(q, x - 0.09, 0, -0.14, x + 0.09, 0.05, 0.04, 0.012, { skip: S.bottom }); q.style(L.wood, 0x6d5a48).shade(0.9, 0.75); } }
    q.board(rects.station, -0.95, 0.95, 0.95, 1.95, 0.04, 0.05);
    if (!lod) { q.style(L.paint, 0xb9bdbf, 0.6).shade(0.95, 0.75); for (const y of [0.935, 1.93]) bar(q, -0.97, y, -0.015, 0.97, y + 0.035, 0.05, 0.006, 3); for (const x of [-0.97, 0.935]) bar(q, x, 0.96, -0.015, x + 0.035, 1.94, 0.05, 0.006); for (const x of [-0.8, 0.8]) for (const y of [1.08, 1.8]) drum(q, x, y, [[0.014, 0.04], [0.012, 0.046], [0.004, 0.048]], 8); } // tin frame, bolted through
    q.pop();
    // Buffer stop at the very end: old sleepers and a red disc.
    q.push(0, 0, HEAD + 0.9);
    q.style(L.wood, 0x6a5646).shade(0.9, 0.7); if (lod) q.box(-1.15, 0.45, -0.16, 1.15, 0.95, 0.1); else for (const [y, k] of [[0.45, 0.02], [0.705, -0.01]]) soft(q, -1.15 + k, y, -0.16, 1.15 + k, y + 0.245, 0.1, 0.016, { turn: true }); q.style(L.paint, RUST, 0.1); for (const s of [-1, 1]) { q.box(s * GAUGE - 0.07, -0.1, -0.1, s * GAUGE + 0.07, 1.05, 0.02); if (lod < 2) q.tube([s * GAUGE, 0.95, -0.05], [s * GAUGE, -0.1, -1.5], 0.05, 5); }
    q.style(L.paint, 0xb3281c, 0.3).plate(0, 1.32, 0.05, 0.24, lod ? 8 : 18); q.pop();
  });
  inPlace(X1 - 0.1, floor, -24, -Math.PI / 2, (q, lod) => { q.style(L.stone, 0x9d978b).shade(0.8).box(-2.0, -1.9, -1.85, 2.0, -0.2, 0.1, S.bottom | S.top); street.busShelter(q, lod); });
  inPlace(X1 - 0.4, floor, -32.5, -Math.PI / 2, (q, lod) => street.streetLamp(q, lod, { h: 4.6, reach: 0.9 }));
  inPlace(0, 0, -23.6, 0, railcar);
  for (const [x, zz, turn, tint] of [[3.0, -7.9, 0.15, 0x3f5f78], [3.55, -7.8, 0.2, 0x8a3a34], [4.15, -7.9, 0.1, 0x9aa0a4]]) { const [a, b] = local(x, zz); parked.place('bicycle', a, h(a, b) + 0.035, b, yaw + turn, { colour: tint }); }
  for (const [x, zz, r, t] of [[6.4, -17, 0.8, 1.2], [6.1, -20.6, 0.6, 0.9], [6.6, -29.4, 0.9, 1.5], [6.0, -32.8, 0.7, 1.0], [5.7, -12.6, 0.5, 0.7]]) { const [a, b] = local(x, zz); stand(a, b, yaw, (q, lod) => shrub(q, 0, 0, 0, r, t, 0x54713a, lod, rng(zz * 7))); }
  cell.proxy.push(O[0], land, O[1], yaw);
  cell.proxy.box(-1.36, 0.45, -23.6 - HALF, 1.36, 3.45, -23.6 + HALF); cell.proxy.box(X0, -0.9, Z0, X1, floor, Z1, S.bottom); cell.proxy.push(X1 - 0.1, floor, -24, -Math.PI / 2).box(-2, 2.35, -1.8, 2, 2.6, 0.2); cell.proxy.box(-1.75, 0, -1.55, 1.75, 2.3, -1.4); cell.proxy.pop(); cell.proxy.pop();
  const solid = (x, zz, hx, hz, y0, y1) => { const [a, b] = local(x, zz); box(a, b, hx, hz, yaw, y0, y1); };
  solid(0, -23.6, 1.4, HALF + 0.3, ground - 0.2, land + 3.4); solid((X0 + X1) / 2, (Z0 + Z1) / 2, (X1 - X0) / 2, (Z1 - Z0) / 2, ground - 0.5, land + floor + 0.6); solid(0, HEAD + 0.9, 1.2, 0.3, ground - 0.2, land + 1.4);
  const [cx, cz] = local(3.2, -23.5); claim(cx, cz, 4.6, 12, yaw, 'station');
  const [vx, vz] = local(-7, -18); claim(vx, vz, 6, 11, yaw, 'view');
  placement.walkways.push({ points: [[3, Z1 + 5], [3, Z1], [3, -23], [3, Z0 + 1]].map(([x, zz], i) => { const [a, b] = local(x, zz); return { x: a, y: i ? land + floor + 0.02 : h(a, b) + 0.03, z: b }; }), width: 1.6, kind: 'lane' });
  const [px, pz] = local(3.6, -24); placement.spots.push({ kind: 'busstop', x: px, y: land + floor + 0.15, z: pz, yaw: yaw - Math.PI / 2 });
  return { rail: Math.round(z - HEAD) };
}
