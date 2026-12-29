// Everyday traffic, described as smooth solids and skinned with charts for the
// flanks, the upper surfaces and both ends. Origin on the ground at mid length,
// +z forward, +x left. Dimensions are those of ordinary Japanese vehicles; the
// designs and markings are our own.
import { lerp, smoothstep } from '../core/math.js';
import { Geo } from './mesh.js';
import { R } from './regions.js';
import { Field, smax, smin, trace as march } from './sdf.js';

const sq = (x) => x * x;
const LEAST = 0.02; // step along panels a ray grazes
const trace = (f, ox, oy, oz, dx, dy, dz, far) => march(f, ox, oy, oz, dx, dy, dz, far, LEAST);

// Smooth curve through [x, y] points, x ascending.
function spline(pts) {
  const n = pts.length, m = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 1;
    while (x > pts[i][0]) i++;
    const a = pts[i - 1], b = pts[i], h = b[0] - a[0], t = (x - a[0]) / h, s = 1 - t;
    return a[1] * (1 + 2 * t) * s * s + b[1] * t * t * (3 - 2 * t) + h * t * s * (m[i - 1] * s - m[i] * t);
  };
}

// Positive inside a convex outline, corners eased by k.
export function inside(poly, k = 0.05) {
  let cx = 0, cy = 0;
  for (const p of poly) { cx += p[0] / poly.length; cy += p[1] / poly.length; }
  const edges = poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    let nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l;
    if ((cx - p[0]) * nx + (cy - p[1]) * ny < 0) { nx = -nx; ny = -ny; }
    return [nx, ny, -(p[0] * nx + p[1] * ny)];
  });
  return (a, b) => {
    let d = 1e3;
    for (const e of edges) d = smin(d, a * e[0] + b * e[1] + e[2], k);
    return d;
  };
}

// A car body: a tub with a curved top line and a cabin blended into it.
function carField(p) {
  const top = spline(p.top), flare = p.wheels.filter((w) => w.x > 0);
  const { front, rear, half, sill, belt } = p, ws = p.screen, rw = p.back;
  const k = p.round ?? 0.09, mid = (sill + belt) / 2, reach = p.reach ?? 0.75;
  return (x, y, z) => {
    x = Math.abs(x);
    let side = half - p.barrel * sq((y - mid) / (belt - mid)) - p.taper * (sq(Math.max(0, z - front + reach) / reach) + 0.8 * sq(Math.max(0, rear + reach - z) / reach));
    side -= (p.crease ?? 0) * smoothstep(0.03, -0.03, y - p.line) * smoothstep(0.42, 0.2, Math.abs(y - p.line));
    if (p.flare) for (const w of flare) side += p.flare * smoothstep(w.r + 0.17, w.r + 0.02, Math.hypot(z - w.z, y - w.r));
    let d = smax(x - side, (y - top(z) + p.crown * x * x) * 0.92, k);
    d = smax(d, z - front + p.noseX * x * x + p.noseY * sq(y - p.noseAt), k * 1.3);
    d = smax(d, rear - z + p.tailX * x * x + (p.tailY ?? 0.12) * sq(y - p.noseAt), k);
    d = smax(d, sill - y, 0.05);
    if (!ws) return d;
    let c = x - (p.cabin - p.tumble * (y - belt) - 0.05 * sq(Math.max(0, y - belt)));
    c = smax(c, (y - ws[0]) * ws[2] + (z - ws[1]) * ws[3] + ws[4] * x * x, p.pillar ?? 0.09);
    c = smax(c, (y - rw[0]) * rw[2] + (z - rw[1]) * rw[3] + rw[4] * x * x, p.pillar ?? 0.09);
    c = smax(c, y - p.roof + 0.035 * x * x + p.arch * sq(z - p.roofZ), p.eave ?? 0.11);
    c = smax(c, Math.min(belt, ws[0]) - 0.2 - y, 0.05);
    c = smax(c, Math.max(z - front + 0.01 + p.noseX * x * x, rear + 0.01 - z + p.tailX * x * x), 0.05);
    return smin(d, c, p.blend ?? 0.07);
  };
}

const E = 0.002;
const slope = (f, x, y, z, axis) => {
  const m = f(x, y, z), a = f(x + E, y, z) - m, b = f(x, y + E, z) - m, c = f(x, y, z + E) - m;
  return [a, b, c][axis] / (Math.hypot(a, b, c) || 1);
};

// First value going from a towards b where ok() holds, refined.
function seek(ok, a, b, steps = 28) {
  let last = a;
  for (let i = 1; i <= steps; i++) {
    const t = lerp(a, b, i / steps);
    if (ok(t)) {
      let lo = last, hi = t;
      for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
      return hi;
    }
    last = t;
  }
  return null;
}

const ease = (u, k) => lerp(u, 0.5 - 0.5 * Math.cos(Math.PI * u), k);

// Limits of a panel, worked out once at full resolution and sampled by the far versions.
function limits(b, key, n, count, make) {
  const full = (b.memo[key] ??= make(count));
  return n === count ? full : Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * count, k = Math.min(count - 1, Math.floor(t)), u = t - k;
    return full[k].map((v, c) => lerp(v, full[k + 1][c], u));
  });
}

// Panels of one half (x > 0), each kept to where it faces its own way.
function flank(geo, f, b, q, uv, region) {
  const hit = (y, z) => trace(f, 0, y, z, 1, 0, 0, 1.6);
  const ok = (y, z) => { if (f(0, y, z) >= 0) return false; const x = hit(y, z); return x > 0.05 && slope(f, x, y, z, 0) > 0.5; };
  const any = (z) => { for (let i = 1; i < 6; i++) if (ok(lerp(b.low, b.high, i / 6), z)) return true; return false; };
  const range = limits(b, 'flank', q[0], GRID[0].flank[0], (n) => {
    const z1 = seek(any, b.front + 0.01, 0, 24), z0 = seek(any, b.rear - 0.01, 0, 24), list = [], steps = Math.ceil((b.high - b.low) / 0.06);
    for (let i = 0; i <= n; i++) {
      const z = lerp(z0, z1, ease(i / n, 0.8));
      const hi = seek((y) => ok(y, z), b.high + 0.02, b.low, steps), lo = seek((y) => ok(y, z), b.low - 0.02, b.high, steps);
      list.push([z, lo ?? lerp(b.low, b.high, 0.3), hi ?? lerp(b.low, b.high, 0.3)]);
    }
    return list;
  });
  geo.chart(f, { nu: q[0], nv: q[1], region, uv: (x, y, z) => uv(z, y), ao: 0.05, least: LEAST,
    ray(u, v, r) { const s = range[Math.round(u * q[0])]; r.ox = 0; r.oy = lerp(s[1], s[2], ease(v, 0.3)); r.oz = s[0]; r.dx = 1; r.dy = 0; r.dz = 0; r.far = 1.6; } });
}

// Columns across the width, each running as far as it still faces `axis`.
function fitted(geo, f, b, q, region, uv, axis, sign, span, ray, ok) {
  const first = geo.faces;
  const range = limits(b, axis * sign, q[0], GRID[0][axis === 1 ? 'upper' : 'face'][0], (n) => {
    const steps = Math.ceil((span[1] - span[0]) / 0.1), list = [];
    const top = seek((x) => { for (let i = 1; i < 10; i++) if (ok(x, lerp(span[0], span[1], i / 10))) return true; return false; }, b.half + 0.02, 0, 20);
    for (let i = 0; i <= n; i++) {
      const x = top * (1 - (1 - i / n) ** 1.5), hi = seek((t) => ok(x, t), span[1], span[0], steps), lo = seek((t) => ok(x, t), span[0], span[1], steps);
      list.push([x, lo ?? list.at(-1)[1], hi ?? list.at(-1)[2]]);
    }
    return list;
  });
  geo.chart(f, { nu: q[0], nv: q[1], region, uv, ao: 0.05, least: LEAST, ray(u, v, r) { const s = range[Math.round(u * q[0])]; ray(r, s[0], lerp(s[1], s[2], ease(v, 0.35))); } });
  geo.prune(first, axis, sign, 0.42);
}

function upper(geo, f, b, q, uv, region, least = 0.5) {
  const y0 = b.core;
  fitted(geo, f, b, q, region, uv, 1, 1, [b.rear, b.front],
    (r, x, z) => { r.ox = x; r.oy = y0; r.oz = z; r.dx = 0; r.dy = 1; r.dz = 0; r.far = 4; },
    (x, z) => f(x, y0, z) < 0 && slope(f, x, y0 + trace(f, x, y0, z, 0, 1, 0, 4), z, 1) > least);
}

function face(geo, f, b, q, dir, uv, region, least = 0.5) {
  const z0 = b.mid;
  fitted(geo, f, b, q, region, uv, 2, dir, [b.low - 0.02, b.high + 0.02],
    (r, x, y) => { r.ox = x; r.oy = y; r.oz = z0; r.dx = 0; r.dy = 0; r.dz = dir; r.far = 6; },
    (x, y) => f(x, y, z0) < 0 && slope(f, x, y, z0 + dir * trace(f, x, y, z0, 0, 0, dir, 6), 2) * dir > least);
}

const GRID = [
  { flank: [34, 16], upper: [9, 34], face: [10, 14], arch: 16 },
  { flank: [17, 7], upper: [4, 16], face: [5, 7], arch: 8 },
  { flank: [9, 4], upper: [2, 9], face: [2, 4], arch: 0 },
];

// ---- The fleet. Windows and lamps are outlines in side view (z, y) or end view (x, y).
const wheels = (track, front, rear, r, w, kind) => [[1, front, true], [-1, front, true], [1, rear, false], [-1, rear, false]]
  .map(([s, z, steer]) => ({ x: s * track, z, r, w, steer, kind }));

export const FLEET = {
  hatch: {
    length: 3.94, width: 1.7, height: 1.51, mass: 1080, wheels: wheels(0.735, 1.27, -1.25, 0.3, 0.185, 'cover'),
    front: 1.97, rear: -1.97, half: 0.85, sill: 0.2, belt: 0.98, line: 0.72, crease: 0.012, roof: 1.51, roofZ: -0.25, arch: 0.035,
    top: [[-1.97, 0.99], [-1, 1.0], [0.4, 1.0], [1.05, 0.985], [1.5, 0.9], [1.85, 0.79], [1.97, 0.74]],
    barrel: 0.035, taper: 0.13, flare: 0.014, crown: 0.07, noseX: 0.22, noseY: 0.35, noseAt: 0.5, tailX: 0.1,
    screen: [0.985, 1.16, 0.846, 0.533, 0.12], back: [1.0, -1.955, 0.5, -0.866, 0.1], cabin: 0.8, tumble: 0.27,
    windows: [[[0.86, 1.02], [0.18, 1.4], [-0.22, 1.42], [-0.22, 1.0]], [[-0.3, 1.0], [-0.3, 1.42], [-0.95, 1.39], [-1.12, 1.02]], [[-1.2, 1.04], [-1.03, 1.37], [-1.3, 1.33], [-1.52, 1.08]]],
    screenOutline: [[0.72, 1.0], [0.575, 1.44], [0, 1.455], [-0.3, 1.0]], backOutline: [[0.68, 1.04], [0.56, 1.4], [0, 1.42], [-0.3, 1.03]],
    lampFront: { end: [[0.44, 0.62], [0.47, 0.77], [0.9, 0.84], [0.9, 0.68]], side: [[1.5, 0.79], [2.0, 0.79], [2.0, 0.62], [1.78, 0.66]] },
    lampRear: { end: [[0.62, 0.72], [0.6, 0.98], [0.9, 0.98], [0.9, 0.74]], side: [[-1.68, 0.96], [-2, 0.98], [-2, 0.72], [-1.8, 0.76]] },
    turnRear: { end: [[0.62, 0.64], [0.62, 0.715], [0.9, 0.73], [0.9, 0.655]] }, turnFront: { end: [[0.52, 0.46], [0.52, 0.51], [0.74, 0.53], [0.74, 0.475]] },
    plate: [0.42, 0.79], mirror: [0.8, 0.9, 1.02], seat: { x: 0.37, y: 0.5, z: 0.0 }, dash: [0.86, 0.95], rows: [0.0, -0.85],
  },
  sedan: {
    length: 4.52, width: 1.73, height: 1.46, mass: 1320, wheels: wheels(0.755, 1.38, -1.28, 0.31, 0.2, 'alloy'),
    front: 2.26, rear: -2.26, half: 0.865, sill: 0.2, belt: 0.93, line: 0.7, crease: 0.012, roof: 1.46, roofZ: -0.3, arch: 0.05,
    top: [[-2.26, 0.93], [-1.95, 0.98], [-1.5, 0.97], [-0.5, 0.94], [0.7, 0.935], [1.2, 0.91], [1.8, 0.81], [2.15, 0.72], [2.26, 0.68]],
    barrel: 0.035, taper: 0.12, flare: 0.012, crown: 0.06, noseX: 0.2, noseY: 0.4, noseAt: 0.48, tailX: 0.1,
    screen: [0.93, 1.13, 0.87, 0.493, 0.12], back: [0.97, -1.62, 0.86, -0.51, 0.12], cabin: 0.8, tumble: 0.33,
    windows: [[[0.84, 0.97], [0.13, 1.36], [-0.2, 1.375], [-0.2, 0.96]], [[-0.29, 0.96], [-0.29, 1.375], [-0.8, 1.345], [-1.02, 0.98]]],
    screenOutline: [[0.72, 0.965], [0.55, 1.395], [0, 1.41], [-0.3, 0.965]], backOutline: [[0.68, 1.0], [0.55, 1.36], [0, 1.375], [-0.3, 1.0]],
    lampFront: { end: [[0.4, 0.6], [0.44, 0.72], [0.9, 0.77], [0.9, 0.64]], side: [[1.8, 0.73], [2.3, 0.73], [2.3, 0.58], [2.08, 0.62]] },
    lampRear: { end: [[0.42, 0.74], [0.44, 0.88], [0.9, 0.9], [0.9, 0.72]], side: [[-1.98, 0.86], [-2.3, 0.88], [-2.3, 0.68], [-2.12, 0.72]] },
    turnRear: { end: [[0.3, 0.75], [0.3, 0.87], [0.405, 0.875], [0.385, 0.745]] }, turnFront: { end: [[0.54, 0.43], [0.54, 0.48], [0.76, 0.5], [0.76, 0.445]] },
    plate: [0.4, 0.62], mirror: [0.8, 0.84, 0.97], seat: { x: 0.37, y: 0.46, z: -0.05 }, dash: [0.8, 0.88], rows: [-0.05, -0.95],
  },
  van: {
    length: 3.4, width: 1.475, height: 1.89, mass: 950, wheels: wheels(0.645, 1.12, -1.3, 0.275, 0.15, 'steel'),
    front: 1.7, rear: -1.7, half: 0.735, sill: 0.24, belt: 1.02, line: 0.86, crease: 0.01, roof: 1.89, roofZ: -0.2, arch: 0.02,
    top: [[-1.7, 1.02], [0.6, 1.02], [1.2, 1.0], [1.55, 0.93], [1.7, 0.86]],
    barrel: 0.02, taper: 0.06, flare: 0.008, crown: 0.05, noseX: 0.16, noseY: 0.12, noseAt: 0.55, tailX: 0.03, tailY: 0.03, round: 0.07,
    screen: [0.98, 1.56, 0.5, 0.866, 0.13], back: [1.0, -1.69, 0.085, -0.996, 0.03], cabin: 0.728, tumble: 0.1, pillar: 0.06, eave: 0.09,
    windows: [[[1.28, 1.05], [0.86, 1.7], [0.42, 1.72], [0.42, 1.03]], [[0.3, 1.05], [0.3, 1.71], [-0.62, 1.71], [-0.62, 1.05]], [[-0.74, 1.05], [-0.74, 1.71], [-1.42, 1.69], [-1.5, 1.07]]],
    screenOutline: [[0.65, 1.02], [0.585, 1.74], [0, 1.77], [-0.3, 1.02]], backOutline: [[0.6, 1.12], [0.55, 1.7], [0, 1.72], [-0.3, 1.12]],
    lampFront: { end: [[0.4, 0.68], [0.43, 0.88], [0.76, 0.9], [0.76, 0.7]], side: [[1.42, 0.86], [1.75, 0.86], [1.75, 0.68], [1.5, 0.7]] },
    lampRear: { end: [[0.6, 0.52], [0.6, 0.78], [0.76, 0.78], [0.76, 0.52]] }, turnRear: { end: [[0.6, 0.795], [0.6, 0.9], [0.76, 0.9], [0.76, 0.795]] },
    turnFront: { end: [[0.42, 0.61], [0.42, 0.665], [0.7, 0.685], [0.7, 0.63]] },
    plate: [0.44, 0.56], mirror: [0.735, 1.18, 1.08], seat: { x: 0.33, y: 0.72, z: 0.55 }, dash: [0.98, 1.22], rows: [0.55], cargo: [-1.6, 0.1, 0.62],
  },
  kei: {
    length: 3.395, width: 1.475, height: 1.77, mass: 760, wheels: wheels(0.645, 1.1, -0.82, 0.27, 0.145, 'steel'),
    front: 1.7, rear: 0.53, half: 0.735, sill: 0.3, belt: 1.02, line: 0.86, crease: 0.008, roof: 1.77, roofZ: 0.85, arch: 0.06,
    top: [[0.53, 1.02], [1.1, 1.01], [1.5, 0.96], [1.7, 0.88]],
    barrel: 0.02, taper: 0.05, reach: 0.4, flare: 0.006, crown: 0.05, noseX: 0.16, noseY: 0.1, noseAt: 0.6, tailX: 0.0, tailY: 0.0, round: 0.055,
    screen: [1.0, 1.58, 0.5, 0.866, 0.13], back: [1.0, 0.54, 0.03, -1, 0], cabin: 0.725, tumble: 0.12, pillar: 0.055, eave: 0.09,
    windows: [[[1.33, 1.05], [1.0, 1.6], [0.72, 1.62], [0.66, 1.03]]],
    screenOutline: [[0.65, 1.02], [0.575, 1.63], [0, 1.66], [-0.3, 1.02]], backOutline: [[0.52, 1.14], [0.5, 1.58], [0, 1.6], [-0.3, 1.12]],
    lampFront: { end: [[0.44, 0.7], [0.46, 0.87], [0.76, 0.88], [0.76, 0.72]], side: [[1.5, 0.84], [1.75, 0.84], [1.75, 0.7], [1.56, 0.72]] },
    turnFront: { end: [[0.44, 0.62], [0.44, 0.685], [0.76, 0.7], [0.76, 0.64]] },
    plate: [0.45, 0.5], mirror: [0.735, 1.2, 1.1], seat: { x: 0.33, y: 0.72, z: 0.72 }, dash: [0.98, 1.26], rows: [0.72], bed: true, bodyRear: -1.7,
  },
  lorry: {
    length: 6.05, width: 1.98, height: 2.92, mass: 2900, wheels: [...wheels(0.76, 2.28, -1.55, 0.375, 0.2, 'steel'), { x: 0.52, z: -1.55, r: 0.375, w: 0.2, kind: 'steel' }, { x: -0.52, z: -1.55, r: 0.375, w: 0.2, kind: 'steel' }],
    front: 3.02, rear: 1.36, half: 0.86, sill: 0.42, belt: 1.24, line: 1.02, crease: 0.01, roof: 2.12, roofZ: 1.9, arch: 0.04,
    top: [[1.36, 1.24], [2.3, 1.23], [2.8, 1.18], [3.02, 1.1]],
    barrel: 0.02, taper: 0.06, reach: 0.5, flare: 0.008, crown: 0.04, noseX: 0.12, noseY: 0.07, noseAt: 0.75, tailX: 0, tailY: 0, round: 0.065,
    screen: [1.2, 2.94, 0.3, 0.954, 0.1], back: [1.2, 1.37, 0.0, -1, 0], cabin: 0.85, tumble: 0.09, pillar: 0.07, eave: 0.12,
    windows: [[[2.66, 1.27], [2.4, 1.92], [1.8, 1.95], [1.72, 1.25]]],
    screenOutline: [[0.76, 1.24], [0.7, 1.95], [0, 1.98], [-0.3, 1.24]], backOutline: null,
    lampFront: { end: [[0.5, 0.78], [0.5, 0.98], [0.9, 0.98], [0.9, 0.78]], side: [[2.8, 0.97], [3.1, 0.97], [3.1, 0.79], [2.86, 0.79]] },
    turnFront: { end: [[0.5, 0.68], [0.5, 0.765], [0.9, 0.765], [0.9, 0.68]] },
    plate: [0.58, 0.62], mirror: [0.86, 1.45, 2.62], stalk: true, seat: { x: 0.4, y: 0.98, z: 1.95 }, dash: [1.2, 2.55], rows: [1.95], box: true, bodyRear: -3.02,
  },
  bus: {
    length: 8.95, width: 2.31, height: 3.02, mass: 7600, wheels: [...wheels(1.0, 2.35, -1.95, 0.45, 0.24, 'steel'), { x: 0.7, z: -1.95, r: 0.45, w: 0.24, kind: 'steel' }, { x: -0.7, z: -1.95, r: 0.45, w: 0.24, kind: 'steel' }],
    front: 4.47, rear: -4.47, half: 1.15, sill: 0.33, belt: 1.25, line: 1.05, crease: 0, roof: 3.02, roofZ: 0, arch: 0.002,
    top: [[-4.47, 1.3], [4.47, 1.3]],
    barrel: 0.012, taper: 0.06, reach: 0.4, crown: 0, noseX: 0.09, noseY: 0.015, noseAt: 0.7, tailX: 0.05, tailY: 0.01, round: 0.1,
    screen: [1.3, 4.45, 0.09, 0.996, 0.09], back: [1.3, -4.46, 0.05, -0.9987, 0.05], cabin: 1.147, tumble: 0.025, pillar: 0.11, eave: 0.17, blend: 0.05,
    windows: [[[4.1, 1.32], [4.1, 2.42], [3.4, 2.42], [3.4, 1.32]], ...[[3.28, 2.2], [2.08, 1.0], [0.88, -0.2], [-0.32, -1.4], [-1.52, -2.6], [-2.72, -3.8]].map(([a, b]) => [[a, 1.42], [a, 2.42], [b, 2.42], [b, 1.42]])],
    screenOutline: [[1.0, 1.22], [0.98, 2.42], [0, 2.46], [-0.4, 1.2]], backOutline: [[0.85, 1.6], [0.85, 2.4], [0, 2.42], [-0.4, 1.6]],
    lampFront: { end: [[0.72, 0.66], [0.72, 0.86], [1.06, 0.86], [1.06, 0.66]] }, turnFront: { end: [[0.72, 0.54], [0.72, 0.63], [1.06, 0.63], [1.06, 0.54]] },
    lampRear: { end: [[0.9, 0.86], [0.9, 1.16], [1.08, 1.16], [1.08, 0.86]] }, turnRear: { end: [[0.9, 1.19], [0.9, 1.36], [1.08, 1.36], [1.08, 1.19]] },
    plate: [0.55, 0.62], mirror: [1.12, 2.25, 4.5], stalk: true, seat: { x: 0.62, y: 1.18, z: 3.35 }, dash: [1.3, 4.0], rows: [3.35], benches: true,
  },
  scooter: { length: 1.7, width: 0.66, height: 1.08, mass: 110, wheels: [{ x: 0, z: 0.6, r: 0.205, w: 0.085, steer: true, kind: 'small' }, { x: 0, z: -0.56, r: 0.205, w: 0.09, kind: 'small' }], seat: { x: 0, y: 0, z: 0 } },
};
// Hands, feet and wheel for the driver, relative to the point under their seat.
for (const v of Object.values(FLEET)) {
  if (!v.dash) continue;
  const rise = v.box || v.bed || v.benches || v.cargo ? 0.2 : 0.27;
  v.hub = [v.seat.y + 0.33, v.dash[1] - 0.17];
  v.cab = { floor: -(v.box || v.bed || v.cargo ? 0.4 : v.benches ? 0.42 : 0.24), pedals: v.dash[1] - 0.12 - v.seat.z, hub: [0.33, v.hub[1] - v.seat.z - 0.05], wheel: v.benches ? 0.22 : 0.18, rake: rise > 0.25 ? 0.9 : 0.6 };
}

function interior(geo, v) {
  const s = v.seat, w = v.half - 0.1;
  geo.box([0, v.dash[0] - 0.13, v.dash[1] + 0.05], [w, 0.12, 0.13], R.INTERIOR, { bevel: 0.03 });
  geo.box([-s.x, v.dash[0] - 0.02, v.dash[1] - 0.02], [0.16, 0.045, 0.1], R.INTERIOR, { bevel: 0.02 });
  geo.box([0, s.y - 0.3 - (v.box ? 0.12 : 0), (v.front + (v.bed || v.box ? v.rear : v.rear)) / 2], [w, 0.02, (v.front - v.rear) / 2 - 0.12], R.INTERIOR);
  const seat = (x, z, half, soft = 1) => {
    geo.box([x, s.y - 0.07, z + 0.02], [half, 0.08, 0.24], R.SEAT, { bevel: 0.035 * soft });
    geo.box([x, s.y + 0.26, z - 0.27], [half, 0.31, 0.06], R.SEAT, { bevel: 0.035 * soft, frame: [[1, 0, 0], [0, 0.98, -0.2], [0, 0.2, 0.98]] });
    geo.box([x, s.y + 0.66, z - 0.36], [half * 0.5, 0.085, 0.04], R.SEAT, { bevel: 0.025 * soft });
  };
  v.rows.forEach((z, i) => (i ? seat(0, z, 0.58) : [seat(s.x, z, 0.23), v.benches || seat(-s.x, z, 0.23)]));
  if (v.benches) for (let z = 1.5; z > -4; z -= 0.8) for (const x of [-0.72, 0.72]) seat(x, z, 0.4, 0);
  if (v.cargo) for (const [x, y, z, a, b, c] of [[-0.3, 0.14, -1.1, 0.26, 0.14, 0.36], [0.28, 0.2, -1.15, 0.28, 0.2, 0.3], [-0.25, 0.4, -1.1, 0.22, 0.11, 0.3], [0.1, 0.15, -0.4, 0.4, 0.15, 0.25]]) geo.box([x, v.cargo[2] + y, z], [a, b, c], z > -0.5 ? R.FOAM : R.WOOD, { bevel: 0.01 });
  // Steering wheel in front of the driver, who sits on the right.
  const ring = [], n = v.cab.rake, t = Math.atan2(0.45, n), h = v.hub;
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2; ring.push([-s.x + v.cab.wheel * Math.cos(a), h[0] + v.cab.wheel * Math.sin(a) * Math.cos(t), h[1] + v.cab.wheel * Math.sin(a) * Math.sin(t)]); }
  geo.tube(ring, 0.013, 5, R.BLACK, { caps: false });
  geo.tube([[-s.x, h[0], h[1] + 0.01], [-s.x, h[0] - 0.08, v.dash[1] + 0.05]], 0.035, 6, R.BLACK);
  geo.box([-s.x, h[0], h[1]], [v.cab.wheel * 0.9, 0.018, 0.01], R.BLACK);
}

function mirrors(geo, v, level) {
  const [x, y, z] = v.mirror;
  for (const s of [1, -1]) {
    if (v.stalk) {
      const px = s * (x + 0.19);
      if (level < 2) geo.tube([[s * (x - 0.05), y + 0.32, z - 0.05], [px, y + 0.27, z + 0.08], [px, y - 0.2, z + 0.08], [s * (x - 0.02), y - 0.3, z - 0.02]], 0.012, 4, R.BLACK);
      geo.box([px, y, z + 0.09], [0.09, 0.18, 0.035], R.BLACK, { bevel: 0.025 });
      geo.fan([[px - 0.075, y - 0.16, z + 0.052], [px + 0.075, y - 0.16, z + 0.052], [px + 0.075, y + 0.16, z + 0.052], [px - 0.075, y + 0.16, z + 0.052]], [0, 0, -1], R.MIRROR);
    } else if (level < 2) {
      const px = s * (x + 0.1), f = new Field(0.02);
      f.ellipsoid([px, y, z], [0.115, 0.072, 0.062]).box([px, y, z - 0.075], [0.2, 0.2, 0.05], 0.01, { cut: true, k: 0.015 });
      const n = level ? [7, 4] : [12, 8];
      geo.chart(f.seal(), { nu: n[0], nv: n[1], closed: true, region: v.bed || v.cargo ? R.BLACK : R.PAINT_ART, ao: 0, uv: () => v.blank,
        ray(u, t, r) { const a = u * Math.PI * 2, e = lerp(-1.5, 1.5, t); r.ox = px; r.oy = y; r.oz = z; r.dx = Math.cos(a) * Math.cos(e); r.dy = Math.sin(e); r.dz = Math.sin(a) * Math.cos(e); r.far = 0.2; } });
      geo.box([px, y, z - 0.028], [0.088, 0.052, 0.003], R.MIRROR);
      geo.tube([[s * (x - 0.03), y - 0.05, z + 0.02], [px - s * 0.03, y - 0.035, z]], 0.018, 5, R.BLACK);
    }
  }
}

const plate = (geo, y, z, dir, x = 0) => geo.fan([[x - 0.165, y - 0.0825, z], [x + 0.165, y - 0.0825, z], [x + 0.165, y + 0.0825, z], [x - 0.165, y + 0.0825, z]], [0, 0, dir], R.PLATE,
  { uv: (dir > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[1, 0], [0, 0], [0, 1], [1, 1]]).map(([u, w]) => [u * PLATES.du, w * PLATES.dv]) });
export const PLATES = { du: 128 / 2048, dv: 64 / 2048 };

// Flat lettering that reads the right way round on both flanks.
function lettering(geo, f, cell, z, y, width, both = true) {
  const h = (width * cell.h) / cell.w;
  for (const s of both ? [1, -1] : [1]) {
    const n = 8;
    geo.grid((u, v) => {
      const zz = z + s * (0.5 - u) * -width, yy = y + (v - 0.5) * h;
      return [s * ((f ? trace(f, 0, yy, zz, 1, 0, 0, 2) : cell.x) + 0.004), yy, zz];
    }, { nu: f ? n : 1, nv: 1, region: cell.region ?? R.PAINT_ART, out: (p) => [0, p[1], p[2]], uv: (u, v) => cell.at(s > 0 ? 1 - u : 1 - u, v) });
  }
}

function buildCar(v, art, level) {
  const f = carField(v), q = GRID[level], geo = new Geo(), region = R.PAINT_ART, blank = art.blank;
  v.blank = blank;
  const b = { memo: (v.memo ??= {}), front: v.front, rear: v.rear, low: v.sill, high: v.roof, half: v.half, core: Math.max(v.sill + 0.25, 0.5), mid: (v.front + v.rear) / 2 + (v.length < 5 && !v.bed ? 0.3 : 0) };
  const upright = v.bed || v.box || v.cargo || v.benches;
  flank(geo, f, b, q.flank, art.side, region);
  // Wheel openings, only through the flanks.
  if (level < 2 || upright) for (const w of v.wheels) {
    if (w.x < 0.6 || (v.bed || v.box) && w.z < v.rear) continue;
    geo.split(0, (x, y, z) => w.r + 0.055 - Math.hypot(z - w.z, (y - w.r - 0.01) * 0.98), null, undefined);
  }
  upper(geo, f, b, q.upper, () => blank, region, 0.56);
  face(geo, f, b, q.face, 1, art.front, region, upright ? 0.5 : 0.72);
  face(geo, f, b, q.face, -1, (x, y) => art.rear(-x, y), region, 0.5);
  // Glass: outlines eased at the corners, a black seal around each.
  const panes = v.windows.map((w) => { const d = inside(w, 0.06); return (x, y, z, nx) => (nx > 0.4 ? d(z, y) : -1); });
  const ends = (outline, dir) => { const d = inside([...outline.slice(0, 2), [-outline[1][0], outline[1][1]], [-outline[0][0], outline[0][1]]], 0.08); return (x, y, z, nx, ny, nz) => (nz * dir > 0.2 && nx < 0.75 ? d(x, y) : -1); };
  if (v.screenOutline) panes.push(ends(v.screenOutline, 1));
  if (v.backOutline) panes.push(ends(v.backOutline, -1));
  for (const d of panes) {
    if (level < 2) geo.split(0, (...a) => d(...a) + 0.016, R.BLACK, undefined, region);
    geo.split(0, (...a) => d(...a), level ? R.DARKGLASS : R.GLASS, undefined, level < 2 ? R.BLACK : region);
  }
  const lamp = (l, dir, as) => {
    if (!l) return;
    const e = inside(l.end, 0.04), s = l.side && inside(l.side, 0.04);
    const d = (x, y, z, nx, ny, nz) => {
      if (dir > 0 ? z < v.front - 0.75 : z > v.rear + 0.6) return -9;
      const a = nz * dir > 0.3 || !s ? (nz * dir > 0.2 ? e(x, y) : -9) : -9;
      return s ? Math.max(a, nx > 0.25 ? s(z, y) : -9) : a;
    };
    if (level < 2) geo.refine(0, d, level ? 0.18 : 0.08, region, 2);
    geo.split(0, d, as, undefined, region);
  };
  lamp(v.lampFront, 1, R.LAMP_HEAD);
  lamp(v.turnFront, 1, R.LAMP_LEFT);
  lamp(v.lampRear, -1, R.LAMP_BRAKE);
  lamp(v.turnRear, -1, R.LAMP_LEFT);
  geo.mirror(0, 0, { region: (r) => (r === R.LAMP_LEFT ? R.LAMP_RIGHT : r) });
  // The mirrored half reads its lettering the right way round.
  for (let i = geo.count / 2; i < geo.count; i++) {
    const u = art.other(geo.t[i * 2], geo.t[i * 2 + 1]);
    if (u) { geo.t[i * 2] = u[0]; geo.t[i * 2 + 1] = u[1]; }
  }

  // Everything below and behind the skin.
  const low = v.sill + 0.03, wx = v.wheels[0].x;
  geo.box([0, low + 0.12, (v.front + v.rear) / 2], [wx - 0.16, 0.12, (v.front - v.rear) / 2 - 0.3], R.DARK);
  if (q.arch) for (const w of v.wheels) {
    if (Math.abs(w.x) < 0.6 || (v.bed || v.box) && w.z < v.rear) continue;
    const s = Math.sign(w.x), r = w.r + 0.053;
    geo.grid((u, t) => {
      const a = lerp(-0.25, Math.PI + 0.25, u), z = w.z + r * Math.cos(a), y = w.r + 0.01 + (r * Math.sin(a)) / 0.98;
      const out = trace(f, 0, y, z, 1, 0, 0, 1.6);
      return [s * (t === 0 ? out : t < 0.6 ? out - 0.02 : wx - 0.2), y, z];
    }, { nu: q.arch, nv: 2, region: (i, j) => (j ? R.DARK : R.BLACK), out: (p) => [p[0], 2 * p[1] - w.r, 2 * p[2] - w.z], ao: (u, t) => (t ? 0.3 : 0.7) });
  }
  if (v.bed) bed(geo, v, art, level);
  if (v.box) box(geo, v, art, level);
  const frontAt = (y) => trace(f, 0, y, b.mid, 0, 0, 1, 6) + b.mid, rearAt = (y) => b.mid - trace(f, 0, y, b.mid, 0, 0, -1, 6);
  if (level < 2) {
    plate(geo, v.plate[0], frontAt(v.plate[0]) + 0.012, 1);
    if (!v.bed && !v.box) plate(geo, v.plate[1], rearAt(v.plate[1]) - 0.012, -1);
  }
  mirrors(geo, v, level);
  if (art.words && level < 2) for (const w of art.words) lettering(geo, w.flat ? null : f, w.cell, w.z, w.y, w.width);
  if (level) return { body: geo, glass: null };

  // Wipers and aerial.
  if (v.screenOutline) for (const x of [-0.42, 0.12]) {
    const y0 = v.screenOutline[0][1] + 0.015, y1 = lerp(y0, v.screenOutline[1][1], 0.12);
    const on = (px, y) => (upright ? [px, y, trace(f, px, y, b.mid, 0, 0, 1, 6) + b.mid + 0.02] : [px, y, seekScreen(f, px, y, v) + 0.012]);
    geo.tube([on(x * v.half * 1.2, y0), on(x * v.half * 1.2 + 0.36 * v.half, y1)], 0.008, 4, R.BLACK);
  }
  interior(geo, v);
  const glass = geo.extract(R.GLASS, -0.004);
  return { body: geo, glass };
}

const seekScreen = (f, x, y, v) => { const z0 = v.screen[1] - 1.0; return z0 + trace(f, x, y, z0, 0, 0, 1, 2); };

// Open load bed with folding sides.
function bed(geo, v, art, level) {
  const z0 = v.bodyRear, z1 = 0.47, half = v.half, floor = 0.66, h = 0.145, bevel = level ? 0 : 0.008, zc = (z0 + z1) / 2, zh = (z1 - z0) / 2;
  geo.box([0, floor, zc], [half - 0.01, 0.03, zh], R.PAINT, {});
  const side = (s) => {
    const first = geo.count;
    geo.box([s * (half - 0.015), floor + 0.03 + h, zc], [0.016, h, zh], R.PAINT_ART, { bevel });
    for (let i = first; i < geo.count; i++) { const u = art.side(geo.p[i * 3 + 2], geo.p[i * 3 + 1]); geo.t[i * 2] = u[0]; geo.t[i * 2 + 1] = u[1]; }
  };
  side(1); side(-1);
  const first = geo.count;
  geo.box([0, floor + 0.03 + h, z0 + 0.016], [half - 0.035, h, 0.016], R.PAINT_ART, { bevel });
  for (let i = first; i < geo.count; i++) { const u = art.rear(-geo.p[i * 3], geo.p[i * 3 + 1]); geo.t[i * 2] = u[0]; geo.t[i * 2 + 1] = u[1]; }
  geo.box([0, floor + 0.03 + h, z1 - 0.015], [half - 0.035, h, 0.014], R.PAINT_ART);
  for (let i = geo.count - 24; i < geo.count; i++) { geo.t[i * 2] = art.blank[0]; geo.t[i * 2 + 1] = art.blank[1]; }
  // Guard frame behind the cab.
  if (level < 2) {
    for (const s of [1, -1]) geo.tube([[s * 0.62, floor, z1 - 0.03], [s * 0.62, 1.52, z1 - 0.03]], 0.018, 5, R.PAINT);
    for (const y of [1.18, 1.52]) geo.tube([[-0.62, y, z1 - 0.03], [0.62, y, z1 - 0.03]], 0.016, 5, R.PAINT);
  }
  for (const s of [1, -1]) geo.box([s * 0.36, 0.5, zc - 0.05], [0.045, 0.07, zh - 0.02], R.DARK);
  geo.box([0, 0.46, -0.05], [0.33, 0.12, 0.42], R.DARK);
  geo.box([0.5, 0.45, 0.02], [0.14, 0.11, 0.24], R.BLACK, { bevel: 0.02 });
  geo.box([0, 0.5, z0 + 0.06], [half - 0.05, 0.05, 0.02], R.STEEL);
  for (const s of [1, -1]) {
    geo.box([s * 0.59, 0.56, z0 + 0.03], [0.08, 0.045, 0.02], R.LAMP_BRAKE);
    geo.box([s * 0.47, 0.56, z0 + 0.03], [0.036, 0.045, 0.02], s > 0 ? R.LAMP_LEFT : R.LAMP_RIGHT);
    if (level < 2) geo.grid((u, t) => { const a = lerp(0.35, 2.4, u), w = v.wheels[2]; return [s * lerp(0.72, 0.5, t), w.r + 0.36 * Math.sin(a), w.z - 0.36 * Math.cos(a) * -1]; }, { nu: 7, nv: 1, region: R.BLACK, out: [0, 0.27, v.wheels[2].z] });
  }
  if (level < 2) plate(geo, 0.47, z0 + 0.005, -1);
}

// Aluminium van body on a ladder frame.
function box(geo, v, art, level) {
  const z0 = v.bodyRear, z1 = 1.2, half = v.width / 2, y0 = 0.92, y1 = v.height, zc = (z0 + z1) / 2, zh = (z1 - z0) / 2, yc = (y0 + y1) / 2, yh = (y1 - y0) / 2;
  const first = geo.count;
  geo.box([0, yc, zc], [half, yh, zh], R.ALU, { bevel: level ? 0 : 0.012 });
  for (let i = first; i < geo.count; i++) {
    const p = [geo.p[i * 3], geo.p[i * 3 + 1], geo.p[i * 3 + 2]], n = [geo.n[i * 3], geo.n[i * 3 + 1], geo.n[i * 3 + 2]];
    const u = Math.abs(n[0]) > 0.6 ? art.boxSide(p[2], p[1]) : Math.abs(n[2]) > 0.6 ? art.boxRear(n[2] < 0 ? -p[0] : 0, p[1]) : art.blank;
    geo.t[i * 2] = u[0]; geo.t[i * 2 + 1] = u[1];
  }
  if (level < 2) {
    for (const s of [1, -1]) {
      for (const y of [y0 + 0.02, y1 - 0.02]) geo.box([s * (half + 0.004), y, zc], [0.012, 0.035, zh + 0.006], R.STEEL);
      for (const z of [z0, z1]) geo.box([s * (half - 0.02), yc, z], [0.03, yh, 0.014], R.STEEL);
      geo.box([s * (half - 0.06), 0.62, 0.35], [0.015, 0.035, 0.85], R.STEEL);
      geo.box([s * (half - 0.06), 0.8, 0.35], [0.015, 0.035, 0.85], R.STEEL);
      geo.box([s * 0.86, 0.66, z0 + 0.4], [0.02, 0.2, 0.004], R.DARK);
    }
    geo.box([0.62, 0.62, 0.55], [0.2, 0.17, 0.42], R.STEEL, { bevel: 0.03 });
    geo.box([-0.6, 0.62, 0.7], [0.2, 0.15, 0.25], R.BLACK, { bevel: 0.02 });
  }
  for (const s of [1, -1]) {
    geo.box([s * 0.36, 0.76, zc + 0.3], [0.05, 0.1, zh + 0.35], R.DARK);
    geo.box([s * 0.74, 0.72, z0 + 0.02], [0.13, 0.055, 0.02], R.LAMP_BRAKE);
    geo.box([s * 0.55, 0.72, z0 + 0.02], [0.05, 0.055, 0.02], s > 0 ? R.LAMP_LEFT : R.LAMP_RIGHT);
  }
  geo.box([0, 0.55, z0 + 0.05], [half - 0.1, 0.06, 0.03], R.STEEL);
  geo.box([0, 0.62, -1.55], [0.6, 0.06, 0.06], R.DARK);
  if (level < 2) plate(geo, 0.72, z0 - 0.005, -1);
}

function buildScooter(art, level) {
  const geo = new Geo(), n = level === 0 ? [18, 12] : level === 1 ? [10, 6] : [6, 4], blank = art.blank;
  const blob = (f, c, region, far = 0.9, m = n) => geo.chart(f.seal(), { nu: m[0], nv: m[1], closed: true, region, ao: 0.03, uv: () => blank,
    ray(u, v, r) { const a = u * Math.PI * 2, e = lerp(-1.5, 1.5, v); [r.ox, r.oy, r.oz] = c; r.dx = Math.cos(a) * Math.cos(e); r.dy = Math.sin(e); r.dz = Math.sin(a) * Math.cos(e); r.far = far; } });
  blob(new Field(0.07).cone([0, 0.3, 0.4], [0, 0.92, 0.27], 0.075, 0.075, { sx: 2.5, sz: 0.75 }).ellipsoid([0, 0.78, 0.37], [0.12, 0.17, 0.075]), [0, 0.62, 0.34], R.PAINT_ART);
  blob(new Field(0.06).ellipsoid([0, 0.47, -0.5], [0.155, 0.15, 0.36], { tilt: 0.12 }).ellipsoid([0, 0.56, -0.72], [0.1, 0.075, 0.18], { tilt: -0.1 }).box([0, 0.42, -0.26], [0.13, 0.19, 0.06], 0.05), [0, 0.47, -0.46], R.PAINT_ART);
  blob(new Field(0.05).ellipsoid([0, 0.685, -0.42], [0.135, 0.06, 0.32], { tilt: 0.05 }), [0, 0.68, -0.42], R.BLACK);
  blob(new Field(0.03).ellipsoid([0, 0.97, 0.21], [0.13, 0.085, 0.1]), [0, 0.97, 0.21], R.PAINT_ART);
  blob(new Field(0.03).ellipsoid([0, 0.33, 0.62], [0.065, 0.1, 0.2], { tilt: -0.1 }).box([0, 0.2, 0.6], [0.2, 0.12, 0.3], 0.01, { cut: true }), [0, 0.38, 0.62], R.PAINT_ART, 0.3);
  geo.box([0, 0.3, 0.06], [0.15, 0.03, 0.26], R.BLACK, { bevel: 0.015 });
  geo.box([0, 0.25, -0.35], [0.08, 0.06, 0.26], R.DARK);
  geo.box([0, 0.97, 0.308], [0.075, 0.045, 0.012], R.LAMP_HEAD, { bevel: 0.01 });
  geo.box([0, 0.57, -0.885], [0.075, 0.03, 0.02], R.LAMP_BRAKE, { bevel: 0.01 });
  for (const s of [1, -1]) {
    geo.box([s * 0.15, 0.74, 0.43], [0.03, 0.022, 0.02], s > 0 ? R.LAMP_LEFT : R.LAMP_RIGHT, { bevel: 0.01 });
    geo.box([s * 0.12, 0.57, -0.86], [0.03, 0.02, 0.02], s > 0 ? R.LAMP_LEFT : R.LAMP_RIGHT, { bevel: 0.01 });
    if (level > 1) continue;
    geo.tube([[s * 0.08, 0.98, 0.18], [s * 0.2, 1.0, 0.17], [s * 0.33, 0.985, 0.13]], [0.014, 0.014, 0.018], 6, R.BLACK);
    geo.tube([[s * 0.17, 1.0, 0.19], [s * 0.2, 1.12, 0.17]], 0.006, 4, R.BLACK);
    geo.lathe([[0.001, -0.006], [0.055, -0.006], [0.055, 0.004]], 10, R.MIRROR, { axis: 'z', at: [s * 0.21, 1.17, 0.17] });
    geo.tube([[s * 0.06, 0.2, 0.6], [s * 0.05, 0.62, 0.42]], 0.016, 5, R.STEEL);
  }
  geo.tube([[-0.13, 0.24, -0.3], [-0.14, 0.25, -0.75]], 0.045, 7, R.STEEL);
  if (level < 2) geo.fan([[-0.09, 0.4, -0.9], [0.09, 0.4, -0.9], [0.09, 0.5, -0.92], [-0.09, 0.5, -0.92]], [0, 0, -1], R.PLATE, { uv: [[PLATES.du, 0], [0, 0], [0, PLATES.dv], [PLATES.du, PLATES.dv]] });
  // Delivery box on the carrier.
  geo.box([0, 0.86, -0.77], [0.19, 0.16, 0.18], R.PAINT2, { bevel: level ? 0 : 0.025 });
  return { body: geo, glass: null };
}

export const buildVehicle = (name, art, level) => (name === 'scooter' ? buildScooter(art, level) : buildCar(FLEET[name], art, level));

// Closed, coarse volume for the shadow: the side outline given a width.
export function buildCaster(name) {
  const v = FLEET[name], geo = new Geo();
  if (name === 'scooter') return geo.box([0, 0.55, -0.1], [0.13, 0.33, 0.68], R.PAINT);
  const f = carField(v), n = 14, tops = [];
  for (let i = 0; i <= n; i++) {
    const z = lerp(v.rear + 0.05, v.front - 0.05, i / n);
    tops.push([z, v.sill + 0.05 + trace(f, 0, v.sill + 0.05, z, 0, 1, 0, 4) - 0.03]);
  }
  const wide = (y) => (y > v.belt ? v.cabin - v.tumble * (y - v.belt) : v.half) - 0.05;
  const out = [...tops.map(([z, y]) => [wide(y), y, z])], low = tops.map(([z]) => [v.half - 0.05, v.sill, z]);
  geo.grid((u, t) => { const i = Math.round(u * n), a = out[i], c = low[i]; return [[c[0], c[1], c[2]], [v.half - 0.05, Math.min(a[1], v.belt), a[2]], a, [-a[0], a[1], a[2]], [-(v.half - 0.05), Math.min(a[1], v.belt), a[2]], [-c[0], c[1], c[2]]][Math.round(t * 5)]; },
    { nu: n, nv: 5, region: R.PAINT, out: [0, 0.6, (v.front + v.rear) / 2] });
  for (const [i, d] of [[0, -1], [n, 1]]) geo.fan([low[i], out[i], [-out[i][0], out[i][1], out[i][2]], [-low[i][0], low[i][1], low[i][2]]], [0, 0, d], R.PAINT);
  geo.fan([low[0], low[n], [-low[n][0], low[n][1], low[n][2]], [-low[0][0], low[0][1], low[0][2]]], [0, -1, 0], R.PAINT);
  if (v.bed) geo.box([0, 0.72, (v.bodyRear + 0.5) / 2], [v.half - 0.04, 0.2, (0.5 - v.bodyRear) / 2 - 0.03], R.PAINT);
  if (v.box) geo.box([0, 1.9, (v.bodyRear + 1.2) / 2], [v.width / 2 - 0.04, 0.98, (1.2 - v.bodyRear) / 2 - 0.04], R.PAINT);
  return geo;
}

// ---- Wheels: unit radius 1 along y/z, width 1 along x, outer face towards +x.
export function buildWheel(kind, level) {
  const geo = new Geo(), n = [28, 14, 9][level];
  const tyre = level < 2
    ? [[0.68, 0.46], [0.74, 0.5], [0.9, 0.49], [0.975, 0.42], [1, 0.3], [1, -0.3], [0.975, -0.42], [0.9, -0.49], [0.68, -0.48]]
    : [[0.68, 0.5], [0.94, 0.5], [1, 0.35], [1, -0.35], [0.94, -0.5]];
  geo.lathe(tyre, n, R.RUBBER);
  if (level === 2) { geo.lathe([[0.001, 0.3], [0.7, 0.44]], n, R.STEEL); return geo; }
  geo.lathe([[0.7, 0.47], [0.66, 0.44], [0.62, 0.2]], n, kind === 'steel' || kind === 'small' ? R.STEEL : R.CHROME);
  if (kind === 'steel') {
    geo.lathe([[0.62, 0.2], [0.52, 0.18], [0.42, 0.3], [0.3, 0.32], [0.24, 0.24], [0.2, 0.36], [0.001, 0.37]], n, R.STEEL);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; geo.lathe([[0.001, 0.006], [0.055, 0.0]], 6, R.DARK, { at: [0.245, 0.5 * Math.cos(a), 0.5 * Math.sin(a)] }); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; geo.lathe([[0.001, 0.07], [0.035, 0.07], [0.035, 0]], 6, R.CHROME, { at: [0.3, 0.25 * Math.cos(a), 0.25 * Math.sin(a)] }); }
  } else if (kind === 'small') {
    geo.lathe([[0.62, 0.05], [0.2, 0.18], [0.001, 0.2]], n, R.BLACK);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; geo.box([0.2, 0.4 * Math.cos(a), 0.4 * Math.sin(a)], [0.12, 0.25, 0.09], R.STEEL, { frame: [[1, 0, 0], [0, Math.cos(a), Math.sin(a)], [0, -Math.sin(a), Math.cos(a)]] }); }
  } else {
    const spokes = kind === 'alloy' ? 5 : 8, wide = kind === 'alloy' ? 0.24 : 0.2;
    geo.lathe([[0.62, 0.1], [0.001, 0.1]], n, R.DARK);
    geo.lathe([[0.2, 0.2], [0.19, 0.4], [0.13, 0.44], [0.001, 0.44]], Math.min(n, 16), R.CHROME);
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const put = (r, w, x) => [x, r * c - w * s, r * s + w * c];
      const edge = (r, w, x) => [put(r, -w, x - 0.1), put(r, -w * 0.75, x), put(r, w * 0.75, x), put(r, w, x - 0.1)];
      const rows = [edge(0.14, wide * 0.42, 0.42), edge(0.42, wide * 0.36, 0.44), edge(0.67, wide * 0.6, 0.45)];
      geo.grid((u, t) => rows[Math.round(t * 2)][Math.round(u * 3)], { nu: 3, nv: 2, region: R.CHROME, out: (p) => [p[0] - 1, p[1], p[2]] });
    }
  }
  geo.lathe([[0.001, -0.4], [0.68, -0.44]], n, R.DARK);
  return geo;
}

export const BICYCLE = { wheels: [0.53, -0.52], r: 0.33 };
export function buildBicycle(level) {
  const geo = new Geo(), n = level ? 4 : 6, bar = (r, region, ...p) => geo.tube(p, r, n, region);
  const [f, b] = BICYCLE.wheels, y = BICYCLE.r;
  bar(0.019, R.PAINT, [0, 0.72, f - 0.12], [0, 0.42, 0.08], [0, 0.29, -0.06], [0, 0.29, -0.1]);
  bar(0.017, R.PAINT, [0, 0.27, -0.08], [0, 0.72, -0.24]);
  bar(0.02, R.PAINT, [0, 0.62, f - 0.09], [0, 0.82, f - 0.16]);
  bar(0.013, R.CHROME, [0, 0.7, -0.23], [0, 0.82, -0.27]);
  for (const s of [1, -1]) {
    bar(0.011, R.PAINT, [s * 0.03, 0.29, -0.08], [s * 0.06, y, b]);
    bar(0.01, R.PAINT, [s * 0.02, 0.64, -0.21], [s * 0.06, y, b]);
    bar(0.013, R.CHROME, [s * 0.04, 0.62, f - 0.1], [s * 0.05, 0.5, f - 0.05], [s * 0.05, y, f]);
    bar(0.011, R.CHROME, [0, 0.9, f - 0.19], [s * 0.12, 1.0, f - 0.21], [s * 0.26, 0.98, f - 0.31], [s * 0.27, 0.975, f - 0.38]);
    bar(0.016, R.BLACK, [s * 0.262, 0.98, f - 0.32], [s * 0.272, 0.974, f - 0.42]);
  }
  bar(0.013, R.CHROME, [0, 0.8, f - 0.155], [0, 0.91, f - 0.19]);
  const seat = new Field(0.03).ellipsoid([0, 0.85, -0.33], [0.085, 0.03, 0.09]).cone([0, 0.85, -0.3], [0, 0.85, -0.14], 0.045, 0.022, { sy: 0.7 }).seal();
  geo.chart(seat, { nu: level ? 6 : 12, nv: level ? 3 : 6, closed: true, region: R.BLACK, ao: 0, ray(u, v, r) { const a = u * Math.PI * 2, e = lerp(-1.5, 1.5, v); r.ox = 0; r.oy = 0.85; r.oz = -0.27; r.dx = Math.cos(a) * Math.cos(e); r.dy = Math.sin(e); r.dz = Math.sin(a) * Math.cos(e); r.far = 0.3; } });
  // Basket, mudguards, chain case, carrier.
  const w = (u, t) => { const a = u * Math.PI * 2, c = Math.sign(Math.cos(a)) * Math.min(1, Math.abs(Math.cos(a)) * 1.3), s = Math.sign(Math.sin(a)) * Math.min(1, Math.abs(Math.sin(a)) * 1.3); return [c * lerp(0.13, 0.17, t), lerp(0.7, 0.93, t), f + 0.1 + s * lerp(0.09, 0.12, t)]; };
  geo.grid(w, { nu: 16, nv: 1, closed: true, region: R.STEEL, out: [0, 0.8, f + 0.1] });
  geo.box([0, 0.7, f + 0.1], [0.125, 0.004, 0.085], R.STEEL);
  for (const [z, a0, a1] of [[f, 0.2, 2.2], [b, 0.5, 2.9]]) geo.grid((u, t) => { const a = lerp(a0, a1, u); return [(t - 0.5) * 0.055, y + 0.355 * Math.sin(a), z + 0.355 * Math.cos(a)]; }, { nu: level ? 6 : 12, nv: 1, region: R.STEEL, out: [0, y, z] });
  geo.box([-0.055, 0.31, -0.3], [0.012, 0.055, 0.25], R.STEEL, { bevel: 0.01 });
  geo.box([0, 0.72, b - 0.02], [0.07, 0.008, 0.19], R.STEEL);
  geo.box([0, 0.55, b - 0.36], [0.025, 0.025, 0.01], R.LAMP_BRAKE);
  geo.box([0.06, 0.6, f + 0.06], [0.025, 0.03, 0.03], R.CHROME, { bevel: 0.008 });
  return geo;
}
export function buildBicycleWheel(level) {
  const geo = new Geo(), n = level ? 14 : 28;
  geo.lathe([[0.93, 0.02], [0.965, 0.022], [1, 0], [0.965, -0.022], [0.93, -0.02]].map(([r, a]) => [r, a * 2]), n, R.RUBBER);
  geo.lathe([[0.93, 0.035], [0.9, 0.03], [0.9, -0.03], [0.93, -0.035]], n, R.CHROME);
  if (!level) for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, d = i & 1 ? 0.05 : -0.05; geo.tube([[d, 0.05 * Math.cos(a + 0.6), 0.05 * Math.sin(a + 0.6)], [0, 0.9 * Math.cos(a), 0.9 * Math.sin(a)]], 0.0045, 3, R.CHROME, { caps: false }); }
  geo.lathe([[0.001, 0.14], [0.05, 0.14], [0.05, -0.14], [0.001, -0.14]], 6, R.CHROME);
  return geo;
}
