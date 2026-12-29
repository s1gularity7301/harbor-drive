import { clamp, lerp, noise2, smoothstep } from '../../core/math.js';
import { add, boxUV, cross, curve, dot, join, norm, Part, roundBox, skin, stitches, sub } from './geo.js';
import { INK } from './parts.js';
import { rimPoint } from './wheel.js';

// Gloved right hand gripping the rim at three o'clock, in the wheel's face
// space. It is modelled as a distance field of blended capsules and meshed with
// surface nets: the glove flows over the joints instead of being assembled.
// Points are [outward from the rim centre, up, towards the driver] in mm.
const Y0 = 6;
const at = (e, t, d) => { const y = (t + Y0) / 1000, a = Math.asin(clamp(y / 0.178, -0.9, 0.9)); return [(rimPoint(a)[0] + e / 1000), y, d / 1000]; };
const free = (e, t, d) => [0.178 + e / 1000, (t + Y0) / 1000, d / 1000];

export const WRIST = free(47, -36, 47);
const CUFF_DIR = [0.03, -0.735, 0.677];
const along = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];

// [a, b, radius a, radius b, group, blend with group]
const caps = (() => {
  const list = [], add = (a, b, ra, rb, group) => list.push({ a, b, ra: ra / 1000, rb: rb / 1000, group });
  const mcp = [at(30, 38, -13), at(33, 16, -15), at(32, -7, -14), at(29, -28, -11)];
  // Palm: four metacarpals, heel, and the pad of the thumb.
  mcp.forEach((m, i) => add(free(48 - i * 1.5, -28 - i * 7, 40 + i * 1.5), m, 13.5, [12.6, 12.8, 12, 11][i], 0));
  add(free(46, -40, 42), at(31, -30, 10), 14, 12, 0);
  add(free(42, -30, 44), at(21, 6, 33), 15.5, 14, 0);
  // Index lies behind the shift paddle; the others close behind the spoke.
  const f = [
    [mcp[0], at(12, 43, -43), at(-13, 41, -55), at(-32, 38, -55.5), 10.6, 9.8, 9, 8.2],
    [mcp[1], at(8, 19, -39), at(-19, 18, -34), at(-38, 17, -23), 10.8, 10.2, 9.4, 8.4],
    [mcp[2], at(8, -4, -38), at(-18, -4, -33), at(-36, -4, -22), 10.4, 9.8, 9, 8.2],
    [mcp[3], at(8, -26, -34), at(-13, -25, -30), at(-28, -24, -21), 9.4, 8.8, 8.2, 7.6],
  ];
  f.forEach(([a, b, c, d, r0, r1, r2, r3], i) => { add(a, b, r0, r1, i + 1); add(b, c, r1, r2, i + 1); add(c, d, r2, r3, i + 1); });
  // Thumb along the face of the rim.
  const t = [free(38, -18, 40), at(17, 12, 34), at(4, 39, 31.5), at(-5, 64, 27.5)];
  add(t[0], t[1], 13.5, 12.4, 5); add(t[1], t[2], 12.2, 11, 5); add(t[2], t[3], 11, 9.2, 5);
  return list;
})();

const smin = (a, b, k) => { const h = k - Math.abs(a - b); return h > 0 ? Math.min(a, b) - (h * h * 0.25) / k : Math.min(a, b); };

// Capsules flattened for the inner loop: a, b - a, 1 / |b - a|^2, ra, rb - ra.
const CAP = new Float64Array(caps.flatMap((c) => {
  const d = sub(c.b, c.a);
  return [...c.a, ...d, 1 / dot(d, d), c.ra, c.rb - c.ra, c.group];
}));
const group = new Float64Array(6);

function field(x, y, z) {
  group.fill(9);
  for (let i = 0; i < CAP.length; i += 10) {
    const px = x - CAP[i], py = y - CAP[i + 1], pz = z - CAP[i + 2], ax = CAP[i + 3], ay = CAP[i + 4], az = CAP[i + 5];
    let t = (px * ax + py * ay + pz * az) * CAP[i + 6];
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - ax * t, ey = py - ay * t, ez = pz - az * t, d = Math.sqrt(ex * ex + ey * ey + ez * ez) - (CAP[i + 7] + CAP[i + 8] * t), k = CAP[i + 9];
    group[k] = smin(group[k], d, k ? 0.004 : 0.010);
  }
  let palm = group[0];
  // A short stub past the wrist; the gauntlet that covers it belongs to the forearm.
  const px = x - WRIST[0], py = y - WRIST[1], pz = z - WRIST[2];
  const s = px * CUFF_DIR[0] + py * CUFF_DIR[1] + pz * CUFF_DIR[2];
  const qx = px - CUFF_DIR[0] * s, qy = py - CUFF_DIR[1] * s, qz = pz - CUFF_DIR[2] * s;
  const flat = Math.sqrt(qx * qx * 1.35 + qy * qy + qz * qz), r = 0.0272;
  const cuff = Math.max(flat - r, s - 0.026, -0.022 - s);
  palm = smin(palm, cuff, 0.014);
  let fingers = group[1];
  for (let i = 2; i < 5; i++) fingers = smin(fingers, group[i], 0.0022);
  let d = smin(palm, fingers, 0.0065);
  d = smin(d, group[5], 0.0075);
  return d;
}

const SPAN = [0.161, 0.1932, 0.1748], ORG = [0.112, -0.112, -0.071];

function surfaceNet(CELL) {
  const [nx, ny, nz] = SPAN.map((l) => Math.ceil(l / CELL - 1e-6)), sx = nx + 1, sxy = sx * (ny + 1), v = new Float32Array(sxy * (nz + 1)).fill(1);
  const B = 4, reach = CELL * B * 0.9;
  // Coarse probe first: blocks far from the skin keep a constant sign.
  for (let k = 0; k <= nz; k += B) for (let j = 0; j <= ny; j += B) for (let i = 0; i <= nx; i += B) {
    const c = field(ORG[0] + (i + B / 2) * CELL, ORG[1] + (j + B / 2) * CELL, ORG[2] + (k + B / 2) * CELL), far = Math.abs(c) > reach + 0.004;
    for (let c2 = k; c2 < Math.min(k + B, nz + 1); c2++) for (let b = j; b < Math.min(j + B, ny + 1); b++) for (let a = i; a < Math.min(i + B, nx + 1); a++) {
      v[a + b * sx + c2 * sxy] = far ? c : field(ORG[0] + a * CELL, ORG[1] + b * CELL, ORG[2] + c2 * CELL);
    }
  }
  const id = new Int32Array(v.length).fill(-1), pos = [], idx = [];
  const corner = [0, 1, sx, sx + 1, sxy, sxy + 1, sxy + sx, sxy + sx + 1];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const o = i + j * sx + k * sxy;
    let mask = 0;
    for (let c = 0; c < 8; c++) if (v[o + corner[c]] < 0) mask |= 1 << c;
    if (mask === 0 || mask === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of edges) {
      const va = v[o + corner[a]], vb = v[o + corner[b]];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      x += (a & 1) + ((b & 1) - (a & 1)) * t;
      y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
      z += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
      n++;
    }
    id[o] = pos.length / 3;
    pos.push(ORG[0] + (i + x / n) * CELL, ORG[1] + (j + y / n) * CELL, ORG[2] + (k + z / n) * CELL);
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
    const o = i + j * sx + k * sxy, s = v[o] < 0;
    if (s !== v[o + 1] < 0) quad(id[o - sx - sxy], id[o - sxy], id[o], id[o - sx], s);
    if (s !== v[o + sx] < 0) quad(id[o - sxy - 1], id[o - 1], id[o], id[o - sxy], s);
    if (s !== v[o + sxy] < 0) quad(id[o - 1 - sx], id[o - sx], id[o], id[o - 1], s);
  }
  return { pos, idx };
}

const GLOVE = [0.040, 0.040, 0.044], PAD = [0.014, 0.014, 0.016], SUIT = [0.036, 0.037, 0.042], CRIMSON = [0.235, 0.010, 0.012];

const H1 = 0.0011;
// Tetrahedral differences: four samples instead of six.
function gradient(x, y, z) {
  const a = field(x + H1, y - H1, z - H1), b = field(x - H1, y - H1, z + H1), c = field(x - H1, y + H1, z - H1), d = field(x + H1, y + H1, z + H1);
  return norm([a - b - c + d, -a - b + c + d, -a + b - c + d]);
}

// Drops a nearby point onto the glove; returns the point and its normal.
function onto(p) {
  let q = p, n = [0, 0, 1];
  for (let k = 0; k < 4; k++) {
    n = gradient(...q);
    q = add(q, n, -clamp(field(...q), -0.006, 0.006));
  }
  return [q, n];
}

// A padded patch laid on the glove around c, its long side along `dir`.
function patch(c, dir, w, h, height, nu = 10, nv = 10) {
  const [o, n] = onto(c), u = norm(add(dir, n, -dot(dir, n))), v = cross(n, u), rows = [];
  for (let j = 0; j <= nv; j++) {
    const row = [];
    for (let i = 0; i <= nu; i++) {
      // Square grid pulled to a rounded outline.
      const a = -1 + (2 * i) / nu, b = -1 + (2 * j) / nv, m = Math.max(Math.abs(a), Math.abs(b)), l = m ? (Math.abs(a / m) ** 5 + Math.abs(b / m) ** 5) ** (1 / 5) : 1;
      const [q, k] = onto(add(add(o, u, (a / l) * w * 0.5), v, (b / l) * h * 0.5));
      row.push(add(q, k, -0.0004 + (height + 0.0004) * (1 - m ** 7) ** 0.5));
    }
    rows.push(row);
  }
  return skin(rows, { flip: true });
}

const seam = (pts, o = {}) => {
  const line = curve(pts, 26).map(onto);
  return stitches(line.map(([p]) => p), line.map(([, n]) => n), { len: 0.0046, gap: 0.0026, r: 0.00062, ...o });
};

// cell: size of the net in metres; above 6 mm the small pieces are left out.
export function buildHand(cell = 0.0046) {
  const { pos, idx } = surfaceNet(cell), rough = cell > 0.006, n = pos.length / 3, nrm = new Float32Array(n * 3), P = new Float32Array(pos);
  // Creases across the wrist and the base of the thumb, broad and shallow.
  const drape = (x, y, z) => {
    const s = (x - WRIST[0]) * CUFF_DIR[0] + (y - WRIST[1]) * CUFF_DIR[1] + (z - WRIST[2]) * CUFF_DIR[2];
    return 0.0010 * Math.exp(-((s - 0.002) ** 2) / 4e-4) * Math.sin(s * 900 + 5 * noise2(x * 60, y * 60)) + 0.0009 * (noise2(x * 95 + 3, y * 95 + z * 70) - 0.5);
  };
  for (let i = 0; i < n; i++) {
    let q = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], g = [0, 1, 0];
    // A Newton step puts the vertex on the true surface, removing grid facets.
    g = gradient(...q);
    q = add(q, g, -clamp(field(...q), -0.3 * cell, 0.3 * cell));
    const w = drape(...q), e = 0.002;
    const slope = [(drape(q[0] + e, q[1], q[2]) - w) / e, (drape(q[0], q[1] + e, q[2]) - w) / e, (drape(q[0], q[1], q[2] + e) - w) / e];
    P.set(add(q, g, w), i * 3);
    nrm.set(norm(sub(g, slope)), i * 3);
  }
  const skinOfHand = new Part(P, nrm, new Float32Array(n * 2), new Uint32Array(idx)).tint(GLOVE), parts = [rough ? skinOfHand : boxUV(skinOfHand)];
  // Red panel over the back of the hand, guards over the knuckles.
  const fwd = norm(sub(at(32, 6, -14), WRIST)), m = rough ? 4 : 12, k = rough ? 2 : 8;
  parts.push(patch(add(free(56, -14, 18), [0, 0, 0]), fwd, 0.040, 0.044, 0.0011, m, m).tint(CRIMSON));
  [[36, 38, -20], [39, 16, -22], [38, -7, -21], [35, -28, -18]].forEach((o, i) => parts.push(patch(at(...o), fwd, 0.017, i === 3 ? 0.013 : 0.0155, 0.0022, k, k).tint(PAD)));
  if (rough) return join(parts);
  // Seams along the thumb and round its base.
  const red = (p) => { p.tint(INK.thread); parts.push(p); };
  red(seam([at(22, 10, 48), at(12, 30, 46), at(2, 50, 44), at(-4, 66, 38)]));
  red(seam([at(33, 26, 22), at(28, 14, 38), at(30, -4, 52), free(36, -22, 62)]));
  return boxUV(join(parts));
}

// The glove's gauntlet: pleats at the wrist, a strap and a bound mouth. It turns
// with the forearm, so a bent wrist never opens a gap.
export function buildGauntlet(fine = true) {
  const m = fine ? 30 : 9, ringAt = (y, r, pleat = 0) => Array.from({ length: m }, (_, i) => {
    const a = (i / m) * Math.PI * 2, k = r + pleat * (0.6 + 0.4 * Math.sin(a * 2 + y * 90)), c = Math.cos(a), q = Math.sin(a);
    return [c * k, y + 0.002 * Math.sin(a + 1), q * k * 0.93];
  });
  const piece = (list, tint) => skin(list.map((l) => ringAt(...l)), { closeU: true }).tint(tint);
  if (!fine) return join([piece([[0.0065, 0.0245], [0.012, 0.0315], [0.058, 0.0352]], GLOVE), piece([[0.0588, 0.0345], [0.0602, 0.0372], [0.0656, 0.0366], [0.063, 0.0300]], CRIMSON)]);
  const pleats = [[0.010, 0.019], [0.0065, 0.0245], [0.0070, 0.0290], [0.0095, 0.0308]];
  for (let y = 0.012; y < 0.026; y += 0.0011) pleats.push([y, 0.0312 + (y - 0.012) * 0.08, 0.0011 * Math.sin((y - 0.012) * 1350)]);
  pleats.push([0.027, 0.0322]);
  const strap = [[0.0265, 0.0318], [0.0268, 0.0338], [0.0278, 0.0344], [0.0412, 0.0350], [0.0422, 0.0344], [0.0425, 0.0326]];
  const tail = [[0.0420, 0.0332], [0.048, 0.0340, 0.0004], [0.054, 0.0349, -0.0004], [0.0592, 0.0354]];
  const bind = [[0.0588, 0.0345], [0.0590, 0.0364], [0.0602, 0.0372], [0.0644, 0.0374], [0.0656, 0.0366], [0.0656, 0.0345], [0.063, 0.0300]];
  const tab = roundBox(0.0034, 0.0105, 0.026, 0.0016, 1).move(0.0352, 0.0348, 0).tint(CRIMSON);
  return join([piece(pleats, GLOVE), piece(strap, PAD), piece(tail, GLOVE), piece(bind, CRIMSON), tab]);
}

// Sleeves: soft tubes with folds, running along +y from the origin, with a red
// stripe let into the outer side.
export function buildSleeve(profile, length, seed, from = 0, fine = true) {
  const m = fine ? 24 : 8, n = fine ? 24 : 5, rows = [];
  for (let j = 0; j <= n; j++) {
    const t = from + ((1 - from) * j) / n;
    let k = 0;
    while (k < profile.length - 2 && t > profile[k + 1][0]) k++;
    const r = lerp(profile[k][1], profile[k + 1][1], smoothstep(profile[k][0], profile[k + 1][0], t));
    rows.push(Array.from({ length: m + 1 }, (_, i) => {
      const a = (i / m) * Math.PI * 2, bend = smoothstep(0.55, 1, seed % 2 ? t : 1 - t);
      const fold = (0.0014 + 0.0026 * bend) * Math.sin(t * (seed % 2 ? 30 : 24) + 2.4 * Math.sin(a + seed) + 5 * noise2(t * 5 + seed, Math.cos(a) * 1.5)) + 0.004 * (noise2(seed + t * 6 + Math.sin(a), seed + Math.cos(a) * 1.6) - 0.5);
      return [Math.cos(a) * (r + fold), t * length, Math.sin(a) * (r + fold) * 0.95];
    }));
  }
  const cut = (a, b) => rows.map((row) => row.slice(a, b + 1));
  const red = fine ? 2 : 1;
  return join([skin(cut(0, red)).tint(CRIMSON), skin(cut(red, m)).tint(SUIT)]);
}
