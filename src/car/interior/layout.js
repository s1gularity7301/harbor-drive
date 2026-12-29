import { CAR } from '../../core/carSpec.js';

// Shared cabin dimensions in car axes (metres). The hull below is the simple
// solid that the glass and trim approximate; it drives baked light and the
// reflections, so both agree about where the windows are.
export const HULL = {
  floorY: 0.155,
  beltY: 0.762,
  roofY: 1.125,
  halfBelt: 0.765,
  halfRoof: 0.53,
  cowlY: 0.722,
  cowlZ: 1.1,
  headerY: 1.12,
  headerZ: 0.13,
  rearZ: -0.57,
  pillar: 0.03,
  sideRear: -0.43,
  rearWindow: { x: 0.29, y0: 0.88, y1: 1.05 },
};

// Every car has the same cabin, made to the roof and glass of the GT-H: its lining follows
// that surface. The table is the same surface sampled every 0.3 m, a stand-in
// for when that module is not there: [x, y] at u = 0, 1.5, 3, 4.5, 6.
const skinModule = Object.values(import.meta.glob('../models/gth/surface.js', { eager: true }))[0];
const SKIN = [
  [1.2, 0, 0.673, 0.402, 0.663, 0.655, 0.636, 0.703, 0.605, 0.722, 0.556],
  [0.9, 0, 0.821, 0.397, 0.809, 0.649, 0.776, 0.715, 0.731, 0.753, 0.668],
  [0.6, 0, 0.963, 0.376, 0.949, 0.618, 0.904, 0.706, 0.826, 0.768, 0.729],
  [0.3, 0, 1.081, 0.35, 1.064, 0.578, 1.007, 0.686, 0.89, 0.77, 0.753],
  [0, 0, 1.153, 0.328, 1.134, 0.544, 1.071, 0.665, 0.928, 0.763, 0.762],
  [-0.3, 0, 1.172, 0.308, 1.154, 0.513, 1.091, 0.638, 0.941, 0.742, 0.768],
  [-0.6, 0, 1.153, 0.283, 1.135, 0.472, 1.074, 0.596, 0.934, 0.701, 0.771],
  [-0.9, 0, 1.113, 0.251, 1.094, 0.419, 1.033, 0.538, 0.913, 0.638, 0.772],
];
const spare = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };

// Point on the canopy, `inset` metres inside it. u: 0 roof centre, 3 rail above
// the side glass, 6 its base; negative u is the car's right.
export function canopy(u, z, inset = 0) {
  const s = u < 0 ? -1 : 1;
  u *= s;
  if (skinModule?.canopyAt) {
    skinModule.canopyAt(u, z, spare);
  } else {
    const f = Math.min(6.999, Math.max(0, (1.2 - z) / 0.3)), j = Math.floor(f), t = f - j;
    const g = Math.min(3.999, u / 1.5), i = Math.floor(g), k = g - i;
    const at = (c) => {
      const a = SKIN[j][1 + i * 2 + c] * (1 - k) + SKIN[j][3 + i * 2 + c] * k;
      const b = SKIN[j + 1][1 + i * 2 + c] * (1 - k) + SKIN[j + 1][3 + i * 2 + c] * k;
      return a * (1 - t) + b * t;
    };
    spare.x = at(0); spare.y = at(1); spare.z = z;
    const a = Math.min(1, u / 4.5) * 0.95;
    spare.nx = Math.sin(a); spare.ny = Math.cos(a); spare.nz = 0;
  }
  return [s * (spare.x - spare.nx * inset), spare.y - spare.ny * inset, spare.z - spare.nz * inset];
}

// Width of the painted pillar band inboard and outboard of the rail.
export const pillarBand = skinModule?.pillarBand ?? (() => [0.03, 0.025]);

export const EYE = CAR.eye;
export const WHEEL = CAR.steeringWheel;

const len = Math.hypot;
const wl = len(HULL.cowlZ - HULL.headerZ, HULL.headerY - HULL.cowlY);
const wn = [(HULL.cowlZ - HULL.headerZ) / wl, (HULL.headerY - HULL.cowlY) / wl]; // y, z
const wd = wn[0] * HULL.cowlY + wn[1] * HULL.cowlZ;
const sl = len(HULL.roofY - HULL.beltY, HULL.halfBelt - HULL.halfRoof);
const sn = [(HULL.roofY - HULL.beltY) / sl, (HULL.halfBelt - HULL.halfRoof) / sl]; // x, y
const sd = sn[0] * HULL.halfBelt + sn[1] * HULL.beltY;

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Fraction of a ray that leaves through glass, starting inside the hull.
export function windowVisibility(px, py, pz, rx, ry, rz, soft = 0.05) {
  const s = rx < 0 ? -1 : 1, H = HULL;
  px *= s; rx *= s;
  const wr = wn[0] * ry + wn[1] * rz, sr = sn[0] * rx + sn[1] * ry;
  const tr = ry > 1e-4 ? (H.roofY - py) / ry : 99;
  const tw = wr > 1e-4 ? (wd - wn[0] * py - wn[1] * pz) / wr : 99;
  const ts = sr > 1e-4 ? (sd - sn[0] * px - sn[1] * py) / sr : 99;
  const tb = rz < -1e-4 ? (H.rearZ - pz) / rz : 99;
  const tf = ry < -1e-4 ? (H.floorY - py) / ry : 99;
  const t = Math.max(0, Math.min(tr, tw, ts, tb, tf));
  const e = soft * t + 0.006, hx = Math.abs(px + rx * t), hy = py + ry * t, hz = pz + rz * t;
  if (t >= tf || t >= tr) return 0;
  if (t >= tw) {
    const half = (sd - sn[1] * hy) / sn[0] - H.pillar;
    return sstep(-e, e, half - hx) * sstep(-e, e, hy - H.cowlY) * sstep(-e, e, H.headerY - 0.03 - hy);
  }
  if (t >= ts) {
    const front = wd - wn[0] * hy - wn[1] * hz - H.pillar * 0.8;
    return sstep(-e, e, hy - H.beltY) * sstep(-e, e, H.roofY - 0.04 - hy) * sstep(-e, e, front) * sstep(-e, e, hz - H.sideRear);
  }
  const w = H.rearWindow;
  return sstep(-e, e, w.x - hx) * sstep(-e, e, hy - w.y0) * sstep(-e, e, w.y1 - hy);
}

const f = (x) => x.toFixed(5);
export const HULL_GLSL = /* glsl */`
float kzWindow(vec3 p, vec3 r, float soft) {
  float s = r.x < 0.0 ? -1.0 : 1.0;
  p.x *= s; r.x *= s;
  float wr = ${f(wn[0])} * r.y + ${f(wn[1])} * r.z, sr = ${f(sn[0])} * r.x + ${f(sn[1])} * r.y;
  float tr = r.y > 1e-4 ? (${f(HULL.roofY)} - p.y) / r.y : 99.0;
  float tw = wr > 1e-4 ? (${f(wd)} - ${f(wn[0])} * p.y - ${f(wn[1])} * p.z) / wr : 99.0;
  float ts = sr > 1e-4 ? (${f(sd)} - ${f(sn[0])} * p.x - ${f(sn[1])} * p.y) / sr : 99.0;
  float tb = r.z < -1e-4 ? (${f(HULL.rearZ)} - p.z) / r.z : 99.0;
  float tf = r.y < -1e-4 ? (${f(HULL.floorY)} - p.y) / r.y : 99.0;
  float t = max(0.0, min(min(tr, tw), min(ts, min(tb, tf))));
  float e = soft * t + 0.006;
  vec3 h = p + r * t;
  float hx = abs(h.x);
  if (t >= tf || t >= tr) return 0.0;
  if (t >= tw) {
    float halfW = (${f(sd)} - ${f(sn[1])} * h.y) / ${f(sn[0])} - ${f(HULL.pillar)};
    return smoothstep(-e, e, halfW - hx) * smoothstep(-e, e, h.y - ${f(HULL.cowlY)}) * smoothstep(-e, e, ${f(HULL.headerY - 0.03)} - h.y);
  }
  if (t >= ts) {
    float front = ${f(wd)} - ${f(wn[0])} * h.y - ${f(wn[1])} * h.z - ${f(HULL.pillar * 0.8)};
    return smoothstep(-e, e, h.y - ${f(HULL.beltY)}) * smoothstep(-e, e, ${f(HULL.roofY - 0.04)} - h.y)
      * smoothstep(-e, e, front) * smoothstep(-e, e, h.z - ${f(HULL.sideRear)});
  }
  return smoothstep(-e, e, ${f(HULL.rearWindow.x)} - hx) * smoothstep(-e, e, h.y - ${f(HULL.rearWindow.y0)})
    * smoothstep(-e, e, ${f(HULL.rearWindow.y1)} - h.y);
}
`;
