// Where cars are about to be. Each moving car is turned into a few swept strips:
// its present course for the next second or so and, while it is on the road, the
// road itself after that. People measure their distance to those strips.
import { clamp } from '../core/math.js';

const SHORT = [0, 0.12, 0.26, 0.44, 0.68, 0.95, 1.2];
const LONG = [1.55, 2.0, 2.6];
const ROAD = [0.5, 1.1, 1.8, 2.6];
const MAX = 16;
export const REACH = 2.7; // seconds looked ahead

export const createThreat = () => ({
  x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, turn: 0, speed: 0, hx: 1, hz: 2.36, on: false, hot: true, s: 0, l: 0, player: false,
  // Per strip: x, z, dx, dz, length, half width, t0, t1.
  strips: new Float64Array(MAX * 8), count: 0, reach: 0,
});

const at = {};

function strip(c, x0, z0, x1, z1, w, t0, t1) {
  if (c.count >= MAX) return;
  const o = c.count++ * 8, d = c.strips;
  let dx = x1 - x0, dz = z1 - z0;
  const l = Math.sqrt(dx * dx + dz * dz);
  if (l > 0.02) { dx /= l; dz /= l; } else { dx = Math.sin(c.yaw); dz = Math.cos(c.yaw); }
  d[o] = x0; d[o + 1] = z0; d[o + 2] = dx; d[o + 3] = dz; d[o + 4] = l > 0.02 ? l : 0; d[o + 5] = w; d[o + 6] = t0; d[o + 7] = t1;
}

export function predict(c, track) {
  c.count = 0;
  const v = c.speed = Math.sqrt(c.vx * c.vx + c.vz * c.vz);
  c.reach = v * REACH + c.hz + 3;
  if (v < 0.25) { strip(c, c.x, c.z, c.x, c.z, c.hx, 0, REACH); return; }
  const slip = Math.atan2(c.vx, c.vz) - c.yaw, w = Math.abs(Math.cos(slip)) * c.hx + Math.abs(Math.sin(slip)) * c.hz;
  const long = Math.abs(Math.cos(slip)) * c.hz + Math.abs(Math.sin(slip)) * c.hx;
  c.half = long;
  const hw = track.widthAt(c.s) / 2, road = Math.abs(c.l) < hw + 0.4;
  let x = c.x, z = c.z, a = Math.atan2(c.vx, c.vz), t = 0;
  const turn = clamp(c.turn, -1.6, 1.6), run = (list) => {
    for (let i = 0; i < list.length; i++) {
      const dt = list[i] - t;
      if (dt <= 0) continue;
      a += turn * dt * Math.exp(-t * 0.8) * 0.5;
      const nx = x + Math.sin(a) * v * dt, nz = z + Math.cos(a) * v * dt;
      strip(c, x, z, nx, nz, w, t, list[i]);
      a += turn * dt * Math.exp(-t * 0.8) * 0.5;
      x = nx; z = nz; t = list[i];
    }
  };
  run(SHORT);
  if (!road) { run(LONG); return; }
  // Along the road, drifting on for a moment at the present sideways speed.
  track.sample(c.s, at);
  const along = c.vx * at.tangent.x + c.vz * at.tangent.z, out = -(c.vx * at.right.x + c.vz * at.right.z);
  let px = c.x, pz = c.z, pt = 0;
  for (let i = 0; i < ROAD.length; i++) {
    const q = ROAD[i], l = clamp(c.l + out * Math.min(q, 0.7), -hw + c.hx * 0.6, hw - c.hx * 0.6);
    track.sample(c.s + along * q, at);
    const nx = at.pos.x - at.right.x * l, nz = at.pos.z - at.right.z * l;
    strip(c, px, pz, nx, nz, w, pt, q);
    px = nx; pz = nz; pt = q;
  }
}

const hit = { gap: 1e9, t: 0, side: 0, nx: 0, nz: 0 };

// Closest any strip comes to a point moving at (mx, mz) from now, with a late start.
export function closest(c, x, z, mx = 0, mz = 0, wait = 0, top = 0, accel = 9) {
  const d = c.strips, half = c.half ?? c.hz;
  hit.gap = 1e9;
  for (let i = 0, o = 0; i < c.count; i++, o += 8) {
    let px = x, pz = z;
    if (top > 0) {
      const t = Math.max(0, (d[o + 6] + d[o + 7]) / 2 - wait), rise = top / accel;
      const run = t < rise ? 0.5 * accel * t * t : top * (t - rise / 2);
      px += mx * run; pz += mz * run;
    }
    const rx = px - d[o], rz = pz - d[o + 1], u = rx * d[o + 2] + rz * d[o + 3], v = rx * d[o + 3] - rz * d[o + 2], len = d[o + 4];
    const du = u < -half ? -half - u : u > len + half ? u - len - half : 0, dv = Math.max(0, Math.abs(v) - d[o + 5]);
    const g = Math.sqrt(du * du + dv * dv);
    if (g < hit.gap) {
      hit.gap = g;
      hit.t = d[o + 6] + (len > 0 ? clamp((u - half) / len, 0, 1) * (d[o + 7] - d[o + 6]) : 0);
      hit.side = v;
      hit.nx = d[o + 3] * Math.sign(v || 1); hit.nz = -d[o + 2] * Math.sign(v || 1);
    }
  }
  return hit;
}

const box = { gap: 0, nx: 0, nz: 0 };
// Distance from a point to the car itself, and the way out.
export function gapToCar(c, x, z) {
  const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = x - c.x, dz = z - c.z;
  const lz = dx * s + dz * k, lx = dx * k - dz * s;
  const ox = Math.abs(lx) - c.hx, oz = Math.abs(lz) - c.hz;
  let nx, nz;
  if (ox > 0 || oz > 0) {
    const ex = Math.max(0, ox) * Math.sign(lx), ez = Math.max(0, oz) * Math.sign(lz), l = Math.sqrt(ex * ex + ez * ez) || 1;
    box.gap = l; nx = ex / l; nz = ez / l;
  } else if (ox > oz) { box.gap = ox; nx = Math.sign(lx) || 1; nz = 0; } else { box.gap = oz; nx = 0; nz = Math.sign(lz) || 1; }
  box.nx = nx * k + nz * s; box.nz = nz * k - nx * s;
  return box;
}
