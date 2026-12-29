// The skin of the Kaze Oroshi: one surface that wraps round the car like water round a
// stone, from under the glass over wings and hips to the sill, and from the middle of the
// nose to the middle of the tail. It is told in a few lines that run round the car
// (KEYS); between them it is as smooth as cubic splines are. The canopy, a black drop
// that sinks into it, comes from exterior/shape.js.
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { createShape, Net, PICTURE, pt } from '../../exterior/shape.js';

// Smooth function through points [at, value], curvature continuous. even, odd: how it goes
// on past the ends, as it does in the mirror of the car's other half.
function spline(points, mirror) {
  let P = points;
  if (mirror) {
    const s = mirror === 'odd' ? -1 : 1, [a, b] = [P[0], P.at(-1)], skip = (q, e) => Math.abs(q[0] - e[0]) > 1e-9;
    const before = P.slice(1, 6).reverse().filter((q) => skip(q, a)).map(([t, y]) => [2 * a[0] - t, s * y]), after = P.slice(-6, -1).reverse().filter((q) => skip(q, b)).map(([t, y]) => [2 * b[0] - t, s * y]);
    P = [...before, ...P, ...after];
  }
  const n = P.length, h = [], M = new Float64Array(n), d = new Float64Array(n), e = new Float64Array(n);
  for (let k = 0; k < n - 1; k++) h.push(P[k + 1][0] - P[k][0]);
  d[0] = 1;
  for (let k = 1; k < n - 1; k++) {
    const a = h[k - 1], b = h[k], r = 6 * ((P[k + 1][1] - P[k][1]) / b - (P[k][1] - P[k - 1][1]) / a), w = k > 1 ? a / d[k - 1] : 0;
    d[k] = 2 * (a + b) - w * (k > 1 ? a : 0);
    e[k] = r - w * (k > 1 ? e[k - 1] : 0);
  }
  for (let k = n - 2; k > 0; k--) M[k] = (e[k] - h[k] * M[k + 1]) / d[k];
  return (t) => {
    let k = 0;
    while (k < n - 2 && t > P[k + 1][0]) k++;
    const a = (P[k + 1][0] - t) / h[k], b = 1 - a, q = (h[k] * h[k]) / 6;
    return a * P[k][1] + b * P[k + 1][1] + ((a ** 3 - a) * M[k] + (b ** 3 - b) * M[k + 1]) * q;
  };
}
// Smooth line through places [a, b], in n steps of equal length
export function curve(points, n) {
  const along = [0];
  for (let k = 1; k < points.length; k++) along.push(along[k - 1] + Math.sqrt(Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1])));
  const fa = spline(points.map((p, k) => [along[k], p[0]])), fb = spline(points.map((p, k) => [along[k], p[1]])), fine = [], len = [0];
  for (let k = 0; k <= 400; k++) { const t = (k / 400) * along.at(-1); fine.push([fa(t), fb(t)]); if (k) len.push(len[k - 1] + Math.hypot(fine[k][0] - fine[k - 1][0], fine[k][1] - fine[k - 1][1])); }
  return Array.from({ length: n + 1 }, (_, i) => { const s = (i / n) * len.at(-1); let k = 1; while (k < 400 && len[k] < s) k++; const f = (s - len[k - 1]) / (len[k] - len[k - 1] || 1); return [lerp(fine[k - 1][0], fine[k][0], f), lerp(fine[k - 1][1], fine[k][1], f)]; });
}

// Takes the ripples out of places on a grid the way a draughtsman's batten does: they move as
// little as they must for their curvature to change evenly. `rows` stiffness across and
// along; `hold(i)` how firmly a row stays; `ends(j)`: which place, and with which sign,
// stands for one past the end. Solved by conjugate gradients.
function fair(c, I, J, [across, alongIt], hold, ends) {
  const N = I * J, T = [];
  for (let i = 0; i < I; i++) for (let j = -2; j < J - 1; j++) {
    const t = [-1, 3, -3, 1].map((w, k) => { const [jj, s] = ends(j + k); return jj < 0 ? null : [jj * I + i, w * s]; });
    if (!t.includes(null)) T.push([alongIt, t]);
  }
  for (let j = 0; j < J; j++) for (let i = 0; i + 3 < I; i++) T.push([across, [-1, 3, -3, 1].map((w, k) => [j * I + i + k, w])]);
  const apply = (x) => {
    const y = x.map((v, k) => v * hold(k % I));
    for (const [w, t] of T) { let s = 0; for (const [k, a] of t) s += a * x[k]; s *= w; for (const [k, a] of t) y[k] += a * s; }
    return y;
  };
  const dot = (a, b) => { let s = 0; for (let k = 0; k < N; k++) s += a[k] * b[k]; return s; };
  const x = Float64Array.from(c), b = x.map((v, k) => v * hold(k % I)), r = apply(x).map((v, k) => b[k] - v);
  let p = r.slice(), rr = dot(r, r);
  for (let n = 0; n < 400 && rr > 1e-14; n++) {
    const q = apply(p), a = rr / dot(p, q);
    for (let k = 0; k < N; k++) { x[k] += a * p[k]; r[k] -= a * q[k]; }
    const next = dot(r, r), f = next / rr;
    rr = next;
    p = p.map((v, k) => r[k] + f * v);
  }
  return x;
}

// ---------------------------------------------------------------- the lines
// Round the car, from the middle of the nose to the middle of the tail. Three lines seen
// from above, [z, x]: the outline, the crest of wings and hips, the inner edge under the
// canopy; their heights, and that of the sill, which is where the paint ends; `in`: how far
// it has drawn in there.
const KEYS = [
  // outline         crest            inner            heights: outline crest inner sill   in    
  [[2.310, 0.000], [1.800, 0.000], [1.080, 0.000], 0.408, 0.690, 0.785, 0.212, 0.180],
  [[2.283, 0.340], [1.810, 0.260], [1.070, 0.170], 0.410, 0.690, 0.785, 0.211, 0.175],
  [[2.185, 0.630], [1.830, 0.520], [1.040, 0.340], 0.417, 0.690, 0.782, 0.206, 0.150],
  [[1.990, 0.850], [1.760, 0.705], [0.980, 0.500], 0.438, 0.748, 0.774, 0.217, 0.100],
  [[1.720, 0.962], [1.590, 0.798], [0.880, 0.610], 0.478, 0.782, 0.762, 0.254, 0.060],
  [[1.360, 0.992], [1.300, 0.830], [0.740, 0.672], 0.500, 0.812, 0.756, 0.272, 0.034],
  [[1.000, 0.964], [0.965, 0.820], [0.580, 0.700], 0.520, 0.796, 0.748, 0.246, 0.024],
  [[0.650, 0.897], [0.630, 0.800], [0.400, 0.712], 0.550, 0.772, 0.744, 0.232, 0.018],
  [[0.250, 0.862], [0.235, 0.786], [0.160, 0.714], 0.580, 0.764, 0.744, 0.235, 0.014],
  [[-0.150, 0.880], [-0.150, 0.791], [-0.140, 0.704], 0.602, 0.788, 0.762, 0.246, 0.014],
  [[-0.580, 0.948], [-0.555, 0.815], [-0.460, 0.672], 0.632, 0.846, 0.798, 0.268, 0.020],
  [[-1.000, 0.992], [-0.950, 0.845], [-0.800, 0.592], 0.662, 0.902, 0.832, 0.300, 0.030],
  [[-1.360, 1.000], [-1.300, 0.855], [-1.110, 0.492], 0.680, 0.922, 0.842, 0.330, 0.038],
  [[-1.750, 0.974], [-1.670, 0.835], [-1.430, 0.370], 0.690, 0.904, 0.834, 0.372, 0.050],
  [[-2.110, 0.912], [-2.020, 0.788], [-1.700, 0.252], 0.712, 0.860, 0.818, 0.470, 0.056],
  [[-2.370, 0.832], [-2.285, 0.735], [-1.890, 0.165], 0.745, 0.827, 0.805, 0.598, 0.050],
  [[-2.505, 0.725], [-2.440, 0.655], [-1.985, 0.112], 0.766, 0.811, 0.798, 0.692, 0.042],
  [[-2.552, 0.560], [-2.500, 0.520], [-2.025, 0.080], 0.772, 0.806, 0.795, 0.727, 0.040],
  [[-2.560, 0.290], [-2.512, 0.275], [-2.052, 0.040], 0.773, 0.805, 0.794, 0.733, 0.040],
  [[-2.560, 0.000], [-2.513, 0.000], [-2.060, 0.000], 0.773, 0.805, 0.794, 0.735, 0.040],
];
const along = [0];
for (let k = 1; k < KEYS.length; k++) along.push(along[k - 1] + Math.hypot(KEYS[k][0][0] - KEYS[k - 1][0][0], KEYS[k][0][1] - KEYS[k - 1][0][1]));
const LENGTH = along.at(-1), line = (of, mirror = 'even') => spline(KEYS.map((k, i) => [along[i], of(k)]), mirror);
const plan = [0, 1, 2].map((i) => [line((k) => k[i][0]), line((k) => k[i][1], 'odd')]);
const [yOut, yCrest, yIn, ySill, inSill] = [3, 4, 5, 6, 7].map((i) => line((k) => k[i]));

// Stations: closer together round the corners of nose and tail
const NV = 46, stations = [];
{
  const bump = (s, at, w) => Math.exp(-(((s - at) / w) ** 2)), dense = (s) => 1 + 0.7 * bump(s, along[3], 0.5) + 1.9 * bump(s, along[16], 0.32), sum = [0], n = 800;
  for (let k = 1; k <= n; k++) sum.push(sum[k - 1] + dense(((k - 0.5) / n) * LENGTH));
  for (let j = 0, k = 1; j < NV; j++) { const want = (j / (NV - 1)) * sum[n]; while (k < n && sum[k] < want) k++; stations.push(((k - 1 + (want - sum[k - 1]) / (sum[k] - sum[k - 1])) / n) * LENGTH); }
}

// One section, from the inner line (0) over the crest (3) and the widest line (7) to the
// sill (10) and a little back under it (11)
const ROWS = 12, FULL = 2.25;
const sectionAt = (s) => {
  const [O, C, I] = plan.map(([z, x]) => [x(s), z(s)]), yo = yOut(s), yc = yCrest(s), yi = yIn(s), ys = ySill(s), din = inSill(s);
  const ix = I[0] - O[0], iz = I[1] - O[1], len = Math.hypot(ix, iz);
  // On the nose there is no crest: one arch from its tip to the windscreen
  const nose = 1 - smoothstep(along[1] + 0.02, along[4] + 0.12, s), pointed = lerp(1.14, 1.62, smoothstep(0, along[3], s));
  return (i) => {
    if (i >= 7) {
      const f = [0, 0.34, 0.68, 1, 1.02][i - 7], d = din * f ** lerp(1.25, 2.2, smoothstep(along[1], along[4], s)) + (i === 11 ? 0.035 : 0);
      return [O[0] + (ix / len) * d, yo - (yo - ys) * f, O[1] + (iz / len) * d];
    }
    let P;
    if (i <= 3) {
      const f = 1 - i / 3;
      P = [lerp(C[0], I[0], f), yc - (yc - yi) * f * f * (3 - 2 * f), lerp(C[1], I[1], f)];
    } else {
      const a = ((i - 3) / 4) * (Math.PI / 2), d = Math.sin(a) ** (2 / FULL), h = Math.cos(a) ** (2 / FULL);
      P = [lerp(C[0], O[0], d), yo + (yc - yo) * h, lerp(C[1], O[1], d)];
    }
    const a = (i / 7) * (Math.PI / 2), d = 1 - Math.sin(a) ** (2 / pointed), h = Math.cos(a) ** (2 / pointed);
    return [O[0] + ix * d, yo + (yi - yo) * h, O[1] + iz * d].map((c, k) => lerp(P[k], c, nose));
  };
};
const net = (() => {
  const want = stations.map((s) => { const at = sectionAt(s); return Array.from({ length: ROWS }, (_, i) => at(i)); });
  // Control points that make the surface pass through these places, found step by step
  const c = want.map((r) => r.map((p) => [...p]));
  const get = (i, j) => {
    const side = j < 0 || j >= NV ? -1 : 1, jj = j < 0 ? -j : j >= NV ? 2 * NV - 2 - j : j;
    const p = i < 0 ? c[jj][0].map((q, k) => 2 * q - c[jj][1][k]) : i >= ROWS ? c[jj][ROWS - 1].map((q, k) => 2 * q - c[jj][ROWS - 2][k]) : c[jj][i];
    return [p[0] * side, p[1], p[2]];
  };
  const W = [1 / 6, 4 / 6, 1 / 6];
  for (let pass = 0; pass < 6; pass++) {
    const off = want.map((r, j) => r.map((p, i) => {
      const o = [...p];
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) get(i + a, j + b).forEach((q, k) => { o[k] -= q * W[a + 1] * W[b + 1]; });
      return o;
    }));
    off.forEach((r, j) => r.forEach((o, i) => o.forEach((q, k) => { c[j][i][k] += q; })));
  }
  // Bonnet and deck, nearly flat, show every ripple: they may move most
  const hold = (i) => (i < 3 ? 0.12 : 1);
  for (let k = 0; k < 3; k++) {
    const mirror = (j) => [j < 0 ? -j : j >= NV ? 2 * NV - 2 - j : j, k === 0 && (j < 0 || j >= NV) ? -1 : 1];
    fair(c.flatMap((r) => r.map((p) => p[k])), ROWS, NV, [0.03, 12], hold, mirror).forEach((q, n) => { const j = Math.floor(n / ROWS); c[j][n % ROWS][k] = k === 0 && j % (NV - 1) === 0 ? 0 : q; });
  }
  return new Net(ROWS, NV, get);
})();
const NU = ROWS, WIDEST = 7, a0 = pt();

// The bonnet lies in a valley between the wings: the skin pressed down inside their crest,
// from the lamps to the foot of the pillars, and the crest itself drawn up a little.
const crestLine = spline([[0.40, 0.780], [0.70, 0.792], [1.00, 0.826], [1.30, 0.842], [1.60, 0.806], [1.90, 0.735], [2.15, 0.660], [2.40, 0.590]]);
const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
const press = (x, z) => {
  const d = crestLine(z) - x;
  return 0.010 * Math.exp(-((d / 0.055) ** 2)) * smoother(0.75, 1.25, z) * smoother(2.05, 1.60, z) - 0.047 * smoother(0.008, 0.185, d) * smoother(0.92, 1.27, z) * smoother(2.26, 1.74, z)
    + 0.007 * smoother(0.76, 0.96, z) * smoother(1.30, 0.98, z) * smoother(-0.02, 0.12, d); // over the corner of the dashboard
};

// The brow: a crisp edge (radius 6 mm) from the inner tip of one lamp round the nose to the
// other, and out in the leaf of the lamp. The bonnet runs into it nearly straight, under it
// the face turns in. It lies along row BROW: near the nose the rows are pushed up or down so
// that they follow it.
const BROW = 6.5, FROM = 5.0, TO = 8.6, FADE = [0.56, 0.82];
const sOf = spline(stations.slice(0, 20).map((s, j) => [j, s]), 'odd'), browY = spline([[0, 0.408], [0.20, 0.419], [0.35, 0.443], [0.515, 0.480], [0.65, 0.500], [0.80, 0.536], [0.95, 0.585]], 'even');
const rowOf = (() => {
  const points = [], end = 16;
  for (let v = 0; sOf(v) < 0.86; v += 0.5) {
    let lo = 4, hi = 8;
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (net.eval(m, v, a0).y > browY(sOf(v))) lo = m; else hi = m; }
    points.push([v, lo - BROW]);
  }
  const line = spline([...points, [end, 0], [end + 1, 0], [end + 2, 0]], 'even');
  return (v) => (v < end ? line(v) : 0);
})();
const skinAt = (u, v, o) => { const t = (u - BROW) / 3; return net.eval(Math.abs(t) < 1 && v < 16 ? u + rowOf(v) * (1 - t * t) ** 3 : u, v, o); };
const bend = (a, b, c, t) => a.map((p, k) => (1 - t) ** 2 * p + 2 * t * (1 - t) * b[k] + t * t * c[k]);
// What a section of the nose is drawn from: where it leaves the skin above and below, the
// edge itself, and how far to either side of that the rounding goes
const drawn = new Map();
const noseAt = (v) => {
  let d = drawn.get(v);
  if (d) return d;
  const at = (u) => { skinAt(u, v, a0); return [a0.x, a0.y, a0.z]; }, slope = (u) => { const a = at(u - 0.01); return at(u + 0.01).map((c, k) => (c - a[k]) / 0.02); };
  const s = sOf(v), A = at(FROM), C = at(TO), up = slope(FROM), down = slope(TO), a = (BROW - FROM) / 2, c = (TO - BROW) / 2;
  // Seen from above the edge lies a finger ahead of the outline of the car
  net.eval(WIDEST, v, a0);
  const l = Math.hypot(a0.nx, a0.nz), X = [a0.x + 0.017 * a0.nx / l, browY(s), a0.z + 0.017 * a0.nz / l];
  const P = A.map((p, k) => p + up[k] * a), Q = C.map((p, k) => p - down[k] * c), near = (q, half) => 0.005 * half / Math.hypot(...X.map((x, k) => x - q[k]));
  d = { A, P, X, Q, C, r0: near(P, a), r1: near(Q, c), w: 1 - smoother(...FADE, s) };
  if (drawn.size > 4000) drawn.clear();
  drawn.set(v, d);
  return d;
};
const browAt = (u, v, o) => {
  skinAt(u, v, o);
  if (u <= FROM || u >= TO) return o;
  const { A, P, X, Q, C, r0, r1, w } = noseAt(v), flank = (u) => (u < BROW ? bend(A, P, X, (u - FROM) / (BROW - FROM)) : bend(X, Q, C, (u - BROW) / (TO - BROW)));
  const p = u > BROW - r0 && u < BROW + r1 ? bend(flank(BROW - r0), X, flank(BROW + r1), (u - BROW + r0) / (r0 + r1)) : flank(u);
  o.x += (p[0] - o.x) * w; o.y += (p[1] - o.y) * w; o.z += (p[2] - o.z) * w;
  return o;
};
const NOSE = (() => { let v = 0; while (sOf(v) < FADE[1]) v += 0.01; return v; })();
const b0 = pt(), b1 = pt(), b2 = pt(), b3 = pt();

export const beltAt = (u, v, out) => {
  if (v < NOSE && u > FROM && u < TO) {
    const h = 0.004;
    browAt(u - h, v, b0); browAt(u + h, v, b1); browAt(u, v - h, b2); browAt(u, v + h, b3); browAt(u, v, out);
    const ax = b1.x - b0.x, ay = b1.y - b0.y, az = b1.z - b0.z, bx = b3.x - b2.x, by = b3.y - b2.y, bz = b3.z - b2.z;
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz);
    out.nx = nx / l; out.ny = ny / l; out.nz = nz / l;
  } else skinAt(u, v, out);
  out.u = u; out.v = v;
  const { x, z } = out;
  if (z > 0.74 && z < 2.26 && x < crestLine(z) + 0.18) {
    // What moves only up and down by a height over the plan turns its normals by the slope
    const h = 1e-4, g = press(x, z), gx = (press(x + h, z) - press(x - h, z)) / (2 * h), gz = (press(x, z + h) - press(x, z - h)) / (2 * h);
    const nx = out.nx - gx * out.ny, nz = out.nz - gz * out.ny, l = Math.hypot(nx, out.ny, nz);
    out.y += g; out.nx = nx / l; out.ny /= l; out.nz = nz / l;
  }
  return out;
};

// ---------------------------------------------------------------- canopy
const CAN = {
  z0: 1.35, dz: 0.3,
  // z      1.35  1.05  .75   .45    .15    -.15   -.45  -.75   -1.05  -1.35  -1.65  -1.95  -2.25  -2.55
  top:    [0.600, .760, .916, 1.055, 1.153, 1.197, 1.190, 1.148, 1.090, 1.022, .952, .878, .788, .680],
  railX:  [0.640, .710, .729, .676, .613, .566, .519, .464, .398, .325, .246, .168, .098, .040],
  railY:  [0.535, .704, .853, .975, 1.066, 1.110, 1.107, 1.062, 1.000, .940, .885, .832, .762, .660],
  baseX:  [0.660, .738, .785, .789, .785, .776, .748, .690, .600, .492, .378, .262, .160, .070],
  baseY:  [0.500, .642, .724, .750, .752, .765, .795, .830, .845, .842, .828, .798, .738, .640],
  fall: [0.10, 0.42],
};
for (const row of ['top', 'railX', 'railY', 'baseX', 'baseY']) CAN[row] = [...fair(CAN[row], 1, CAN[row].length, [0, 0.6], () => 1, (j) => [j < CAN[row].length ? j : -1, 1])];
const pillar = (z) => { const t = smoothstep(0.27, -0.4, z); return [0.0115 + 0.0485 * t, 0.0115 + 0.0345 * t]; };
// Only its canopy is wanted: the belt given here is a stand-in
const flat = Array.from({ length: 4 }, (_, k) => [k * 0.3, 1 - k * 0.6]);
const { canopyAt, canopyGap, pillarBand, CAN_Z0, CAN_DZ, spine } = createShape({
  top: { z0: 2.7, dz: 1, dx: 0.3, rows: Array.from({ length: 4 }, () => [0, 0, 0, 0, 0, 0]) }, out: flat, inner: flat.map(([x, z]) => [x + 0.1, z]),
  rows: Array.from({ length: 4 }, (_, i) => ({ d: [0, 0, 0, 0], y: Array(4).fill(1 - i * 0.2) })), crest: 0, fit: [1, 0, 0, 0], line: 1, canopy: CAN, pillar,
});
export { canopyAt, canopyGap, pillarBand };

// ---------------------------------------------------------------- places on the skin
const probe = pt();
const search = (test, lo, hi, n = 26) => { for (let k = 0; k < n; k++) { const m = (lo + hi) / 2; if (test(m)) lo = m; else hi = m; } return (lo + hi) / 2; };
const vNear = (s) => { let k = 0; while (k < NV - 2 && stations[k + 1] < s) k++; return k + (s - stations[k]) / (stations[k + 1] - stations[k]); };
const FLANK = [vNear(along[2]), vNear(along[15])], ENDS = [vNear(along[5]), vNear(along[12])];
// Station where the belt row u crosses a given z on the flank, or x on nose or tail
export const beltV = (u, { z, frontX, rearX }) => (z !== undefined ? search((m) => beltAt(u, m, probe).z > z, ...FLANK)
  : frontX !== undefined ? search((m) => beltAt(u, m, probe).x < frontX, 0, ENDS[0]) : search((m) => beltAt(u, m, probe).x > rearX, ENDS[1], NV - 1));

// Lengths round the car, along the widest line
const ARC_N = 460, arcs = new Float64Array(ARC_N + 1);
for (let k = 0, px, pz; k <= ARC_N; k++) {
  net.eval(WIDEST, (k / ARC_N) * (NV - 1), probe);
  arcs[k] = k ? arcs[k - 1] + Math.hypot(probe.x - px, probe.z - pz) : 0;
  px = probe.x; pz = probe.z;
}
export const arcEnd = arcs[ARC_N];
export const arcOf = (v) => { const f = clamp((v / (NV - 1)) * ARC_N, 0, ARC_N - 1e-6), k = Math.floor(f); return arcs[k] + (arcs[k + 1] - arcs[k]) * (f - k); };
export const vOfArc = (s) => { let lo = 0, hi = ARC_N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arcs[m] <= s) lo = m; else hi = m; } return ((lo + (s - arcs[lo]) / (arcs[hi] - arcs[lo])) / ARC_N) * (NV - 1); };
export const beltUv = (p) => [arcOf(p.v) / arcEnd, (4 + (p.u / (NU - 1)) * (PICTURE.belt - 12)) / PICTURE.h];
export const uAtHeight = (v, y, from = 4, to = NU - 1.1) => search((m) => beltAt(m, v, probe).y > y, from, to);
const chord = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), ref = pt();
export const below = (row) => (p) => { beltAt(row, p.v, ref); return Math.sign(p.u - row) * chord(p, ref); };
export function beltPoint(row, s, a, depth, out = pt()) { // by the drop a below a row
  const v = vOfArc(s), f = below(row), u = search((m) => f(beltAt(m, v, probe)) < a, Math.max(row - 3, 0), Math.min(row + 4, NU - 1));
  beltAt(u, v, out);
  out.x -= out.nx * depth; out.y -= out.ny * depth; out.z -= out.nz * depth;
  return out;
}
// By distance from the middle of the nose (rear: of the tail) along the outline, and height
export function onSkin(s, y, rear, depth = 0, o = pt()) {
  const v = vOfArc(rear ? arcEnd - s : s);
  beltAt(uAtHeight(v, y), v, o);
  o.x -= o.nx * depth; o.y -= o.ny * depth; o.z -= o.nz * depth;
  return o;
}
// Half width of the skin at a station and height of the side
export const sideX = (z, y) => { const u = search((m) => beltAt(m, beltV(m, { z }), probe).y > y, 4, NU - 1.1, 18); return beltAt(u, beltV(u, { z }), probe).x; };

// The skin seen from above: the place on it over a point of the plan
const seen = [];
for (let u = 0; u <= 7; u += 0.35) for (let v = 0; v <= NV - 1; v += 0.3) { beltAt(u, v, probe); seen.push(u, v, probe.x, probe.z); }
export function topAt(x, z, out, near) {
  let best = 1e9, u = near ? near.u : 0, v = near ? near.v : 0;
  if (!near) for (let k = 0; k < seen.length; k += 4) { const d = (seen[k + 2] - x) ** 2 + (seen[k + 3] - z) ** 2; if (d < best) { best = d; u = seen[k]; v = seen[k + 1]; } }
  for (let k = 0; k < 6; k++) {
    const h = 0.01, { x: x0, z: z0 } = beltAt(u, v, probe);
    beltAt(u + h, v, probe); const xu = (probe.x - x0) / h, zu = (probe.z - z0) / h;
    beltAt(u, v + h, probe); const xv = (probe.x - x0) / h, zv = (probe.z - z0) / h, det = xu * zv - xv * zu;
    if (Math.abs(det) < 1e-7) break;
    u = clamp(u + clamp(((x - x0) * zv - xv * (z - z0)) / det, -0.4, 0.4), 0, 7); v = clamp(v + clamp((xu * (z - z0) - (x - x0) * zu) / det, -0.4, 0.4), 0, NV - 1);
  }
  return beltAt(u, v, out);
}
// Its height, from a table: asked for very often
const CELL = 0.02, TX = 52, TZ = 246, heights = new Float32Array((TX + 1) * (TZ + 1));
for (let i = 0; i <= TX; i++) for (let k = 0, near; k <= TZ; k++) {
  // From place to place the last answer is the best guess, as long as it was one
  const x = i * CELL, z = 2.34 - k * CELL, p = topAt(x, z, ref, near);
  if (near && Math.hypot(p.x - x, p.z - z) > 1e-3) topAt(x, z, p);
  heights[i * (TZ + 1) + k] = p.y;
  near = Math.hypot(p.x - x, p.z - z) < 1e-3 ? { u: p.u, v: p.v } : undefined;
}
export function topY(x, z) {
  const a = clamp(Math.abs(x) / CELL, 0, TX - 1e-6), b = clamp((2.34 - z) / CELL, 0, TZ - 1e-6), i = Math.floor(a), k = Math.floor(b), o = i * (TZ + 1) + k, f = b - k;
  return lerp(lerp(heights[o], heights[o + 1], f), lerp(heights[o + TZ + 1], heights[o + TZ + 2], f), a - i);
}

export const shape = { NU, NV, topAt, topY, beltAt, beltV, arcOf, arcEnd, vOfArc, beltUv, below, beltPoint, uAtHeight, canopyAt, canopyGap, pillarBand, CAN_Z0, CAN_DZ, spine };
export { NU, NV };
