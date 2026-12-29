// Where the car's plan outline overlaps an oriented box: how deep along each of
// the four face directions, and the middle of the shared area.
import { CAR } from '../core/carSpec.js';
import { BODY } from './config.js';

let HALF_W, HALF_L;
export let MID; // centre of the body outline relative to the centre of gravity, along the car
export let REACH; // from there to the furthest corner
export function measure() {
  HALF_W = CAR.width / 2 - 0.02;
  HALF_L = CAR.length / 2;
  MID = (CAR.frontAxleZ + CAR.frontOverhang + CAR.rearAxleZ - CAR.rearOverhang) / 2 - BODY.cgZ;
  REACH = Math.hypot(HALF_W, HALF_L + Math.abs(MID));
}
measure();

export function createOverlap(b) {
  let from = new Float64Array(32), to = new Float64Array(32);
  const o = {
    fx: 0, fz: 1, lx: 1, lz: 0, // the car's forward and left
    c: 1, s: 0, // the box's x axis is (c, -s), its z axis (s, c)
    fbx: 0, fbz: 0, lbx: 0, lbz: 0, // car axes seen from the box
    ox: 0, oz: 0, df: 0, dl: 0, // centre offset along box and car axes
    penX: 0, penZ: 0, penF: 0, penL: 0,
    x: 0, z: 0, area: 0, // middle of the shared area, world
  };

  // Clips the outline (in box axes) to the box and finds its centroid.
  function centre(hx, hz) {
    let n = 4;
    for (let side = 0; side < 4; side++) {
      const k = side >> 1, sign = side & 1 ? -1 : 1, edge = k ? hz : hx;
      let m = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const da = edge - sign * from[i * 2 + k], db = edge - sign * from[j * 2 + k];
        if (da >= 0) {
          to[m * 2] = from[i * 2];
          to[m * 2 + 1] = from[i * 2 + 1];
          m++;
        }
        if (da >= 0 !== db >= 0) {
          const t = da / (da - db);
          to[m * 2] = from[i * 2] + (from[j * 2] - from[i * 2]) * t;
          to[m * 2 + 1] = from[i * 2 + 1] + (from[j * 2 + 1] - from[i * 2 + 1]) * t;
          m++;
        }
      }
      n = m;
      const swap = from;
      from = to;
      to = swap;
      if (n === 0) return false;
    }
    let area = 0, cx = 0, cz = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const w = from[i * 2] * from[j * 2 + 1] - from[j * 2] * from[i * 2 + 1];
      area += w;
      cx += (from[i * 2] + from[j * 2]) * w;
      cz += (from[i * 2 + 1] + from[j * 2 + 1]) * w;
    }
    o.area = Math.abs(area) / 2 + 1e-6;
    if (Math.abs(area) < 1e-9) {
      o.x = from[0];
      o.z = from[1];
    } else {
      o.x = cx / (3 * area);
      o.z = cz / (3 * area);
    }
    return true;
  }

  o.test = (cx, cz, hx, hz, yaw) => {
    const flat = Math.hypot(b.dx, b.dz);
    if (flat < 0.2) return false;
    const fx = o.fx = b.dx / flat, fz = o.fz = b.dz / flat;
    const lx = o.lx = fz, lz = o.lz = -fx;
    const c = o.c = Math.cos(yaw), s = o.s = Math.sin(yaw);
    const dx = b.px + fx * MID - cx, dz = b.pz + fz * MID - cz;
    const fbx = o.fbx = fx * c - fz * s, fbz = o.fbz = fx * s + fz * c;
    const lbx = o.lbx = lx * c - lz * s, lbz = o.lbz = lx * s + lz * c;
    const ox = o.ox = dx * c - dz * s, oz = o.oz = dx * s + dz * c;
    o.penX = HALF_L * Math.abs(fbx) + HALF_W * Math.abs(lbx) + hx - Math.abs(ox);
    if (!(o.penX > 0)) return false;
    o.penZ = HALF_L * Math.abs(fbz) + HALF_W * Math.abs(lbz) + hz - Math.abs(oz);
    if (!(o.penZ > 0)) return false;
    o.df = dx * fx + dz * fz;
    o.dl = dx * lx + dz * lz;
    o.penF = HALF_L + hx * Math.abs(fbx) + hz * Math.abs(fbz) - Math.abs(o.df);
    if (o.penF <= 0) return false;
    o.penL = HALF_W + hx * Math.abs(lbx) + hz * Math.abs(lbz) - Math.abs(o.dl);
    if (o.penL <= 0) return false;

    for (let i = 0; i < 4; i++) {
      const a = i === 0 || i === 3 ? HALF_L : -HALF_L, w = i < 2 ? HALF_W : -HALF_W;
      from[i * 2] = ox + fbx * a + lbx * w;
      from[i * 2 + 1] = oz + fbz * a + lbz * w;
    }
    if (!centre(hx, hz)) return false;
    const { x, z } = o;
    o.x = cx + x * c + z * s;
    o.z = cz - x * s + z * c;
    return true;
  };

  // Height of the car's floor at a spot, so kerbs and ceilings do not count.
  o.floorAt = (x, z) => b.py - b.uy * BODY.cgY + (b.uy > 0.3 ? -(b.ux * (x - b.px) + b.uz * (z - b.pz)) / b.uy : 0);
  return o;
}
