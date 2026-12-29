// Things laid on the ground: lane surfaces, forecourts, terraces, steps, drains.
// Everything follows the real terrain and floats a few centimetres over it, a
// little more in the distant version so it never flickers through.
import { L, S } from './mesher.js';

const LIFT = [0.03, 0.075, 0.11];
// The far level of a cell that also has a near one must not step up at the swap.
const liftOf = (m, lod) => (m.paired ? 0.045 : LIFT[lod]);

export function createGroundwork(world) {
  const h = (x, z) => world.terrainHeight(x, z);

  // Points [x, z] thickened to a strip; n points to the right of travel seen from above.
  function resample(points, step) {
    const out = [];
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], [bx, bz] = points[i], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / step));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
    }
    return out.map(([x, z], i, a) => {
      const p = a[Math.max(0, i - 1)], q = a[Math.min(a.length - 1, i + 1)], dx = q[0] - p[0], dz = q[1] - p[1], k = Math.hypot(dx, dz) || 1;
      return { x, z, nx: -dz / k, nz: dx / k };
    });
  }

  // Paved strip along the points; returns the walked line with heights.
  function lane(cellAt, points, width, { layer = L.asphalt, tint = 0x6b6a67, drain = true, age = 0.6 } = {}) {
    const line = resample(points, 2), half = width / 2;
    for (const lod of [0, 1, 2]) {
      let along = 0;
      // The plain version takes every other point and one strip instead of two.
      for (let i = 1, before = 0; i < line.length; i++) {
        if (lod > 1 && (i & 1) && i < line.length - 1) continue;
        const a = line[before], b = line[i], m = cellAt((a.x + b.x) / 2, (a.z + b.z) / 2).levels.find((q) => q[1] === lod)?.[0];
        before = i;
        if (!m) continue;
        if (along > 48) along -= 48; // whole repeats of every paving
        const len = Math.hypot(b.x - a.x, b.z - a.z), up = liftOf(m, lod);
        const strip = (s0, s1, lift, u0, u1) => {
          const p = (q, s) => { const x = q.x + q.nx * s, z = q.z + q.nz * s; return [x, h(x, z) + lift, z]; };
          const A = p(a, s0), B = p(a, s1), C = p(b, s1), D = p(b, s0);
          const v = m.vertex(A[0], A[1], A[2], 0, 1, 0, u0, along); m.vertex(B[0], B[1], B[2], 0, 1, 0, u1, along); m.vertex(C[0], C[1], C[2], 0, 1, 0, u1, along + len); m.vertex(D[0], D[1], D[2], 0, 1, 0, u0, along + len);
          m.tri(v, v + 1, v + 2); m.tri(v, v + 2, v + 3);
        };
        m.age = age; m.uo = m.vo = 0;
        m.style(layer, tint).shade(0.85);
        if (lod > 1) strip(-half, half, up, 0, width); else { strip(-half, 0, up, 0, half); strip(0, half, up, half, width); }
        if (drain && !lod) { m.style(L.concrete, 0xa9a69b).shade(0.75); strip(half - 0.02, half + 0.34, up + 0.025, 0, 0.36); }
        along += len;
      }
    }
    return line.map((q) => ({ x: q.x, y: h(q.x, q.z) + 0.03, z: q.z }));
  }

  // Rectangle in a frame at (x, z) turned by yaw, from local (x0, z0) to (x1, z1).
  function apron(cell, x, z, yaw, x0, z0, x1, z1, { layer = L.slab, tint = 0xb5b1a6, lift = 0, step = 2, age = 0.6 } = {}) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [m, lod] of cell.levels) {
      const pace = lod > 1 ? Math.max(4, step) : step, nx = Math.max(1, Math.round((x1 - x0) / pace)), nz = Math.max(1, Math.round((z1 - z0) / pace));
      const up = liftOf(m, lod) + lift, base = m.count;
      m.age = age; m.uo = m.vo = 0;
      m.style(layer, tint).shade(0.9);
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const lx = x0 + ((x1 - x0) * i) / nx, lz = z0 + ((z1 - z0) * j) / nz, wx = x + c * lx + s * lz, wz = z - s * lx + c * lz;
        m.vertex(wx, h(wx, wz) + up, wz, 0, 1, 0, lx, -lz);
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i; m.quad(a, a + nx + 1, a + nx + 2, a + 1); }
    }
  }

  // Range of ground heights under a turned rectangle centred on x, z.
  function range(x, z, yaw, hx, hz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let lo = Infinity, hi = -Infinity;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const lx = (hx * i) / 2, lz = (hz * j) / 2, y = h(x + c * lx + s * lz, z - s * lx + c * lz);
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    return { lo, hi };
  }

  return { h, lane, apron, range, resample };
}

// A long face for the plain levels. Their picture sheet cannot repeat, so the face is cut
// where its picture ends and the next piece shows it mirrored. `tall`: also cut upwards.
function spread(m, layer, a, b, c, d, u0, v0, u1, v1, tall) {
  const q = m.plain && m.sheet.surface(layer);
  if (!q) { m.face(a, b, c, d, u0, v0, u1, v1); return; }
  if (!tall) { v1 = Math.min(v1 - v0, q.mh); v0 = 0; }
  const cuts = (from, to, size, off) => { const out = [from]; for (let k = Math.floor((from + off) / size) + 1; k * size - off < to - 0.01; k++) if (k * size - off > from + 0.01) out.push(k * size - off); out.push(to); return out; };
  const us = cuts(u0, u1, q.mw, m.uo), vs = tall ? cuts(v0, v1, q.mh, m.vo) : [v0, v1];
  const at = (u, v) => { const s = (u - u0) / (u1 - u0), t = (v - v0) / (v1 - v0); return a.map((p, i) => (p * (1 - s) + b[i] * s) * (1 - t) + (d[i] * (1 - s) + c[i] * s) * t); };
  m.loose = true;
  for (let i = 1; i < us.length; i++) for (let j = 1; j < vs.length; j++) m.face(at(us[i - 1], vs[j - 1]), at(us[i], vs[j - 1]), at(us[i], vs[j]), at(us[i - 1], vs[j]), us[i - 1], vs[j - 1], us[i], vs[j]);
  m.loose = false;
}

// Level ground held up by walls: flat top at y = 0 of the frame, down to -deep.
export function terrace(m, lod, x0, z0, x1, z1, deep, { wall = L.stone, tint = 0xa09a8d, top = L.dirt, topTint = 0x9a9080, curb = true, batter = 0.12 } = {}) {
  m.age = 0.8;
  m.style(top, topTint).shade(0.9, 0.9); spread(m, top, [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], x0, -z1, x1, -z0, true);
  m.style(wall, tint).shade(0.95, 0.75);
  const b = batter * deep, a = [x0, z1], c = [x1, z0];
  // Faces lean back a little, as dry stone does.
  spread(m, wall, [a[0] - b, -deep, a[1] + b], [c[0] + b, -deep, a[1] + b], [c[0], 0, a[1]], [a[0], 0, a[1]], x0, -deep, x1, 0);
  spread(m, wall, [c[0] + b, -deep, a[1] + b], [c[0] + b, -deep, c[1] - b], [c[0], 0, c[1]], [c[0], 0, a[1]], -z1, -deep, -z0, 0);
  spread(m, wall, [a[0] - b, -deep, c[1] - b], [a[0] - b, -deep, a[1] + b], [a[0], 0, a[1]], [a[0], 0, c[1]], z0, -deep, z1, 0);
  if (curb && lod < 2) { m.style(L.concrete, 0xb4b0a5).shade(0.95); m.box(x0 - 0.05, -0.12, z1 - 0.3, x1 + 0.05, 0.1, z1 + 0.04, S.bottom); if (!lod) { m.box(x0 - 0.05, -0.12, z0, x0 + 0.2, 0.1, z1 - 0.3, S.bottom); m.box(x1 - 0.2, -0.12, z0, x1 + 0.05, 0.1, z1 - 0.3, S.bottom); } }
}

// Straight stair climbing towards -z from the frame's origin, `rise` high over `run`
// metres, with landings; `ground(z)` gives the terrain below it so the sides close.
export function stair(m, lod, { width = 3, rise, run, landings = 0, ground = null, layer = L.granite, tint = 0xb0aca0, rail = false, cheek = 0.32 }) {
  const flights = landings + 1, flat = 1.3, climb = run - landings * flat, half = width / 2;
  const count = Math.max(flights, Math.round(rise / 0.172)), per = Math.round(count / flights);
  const line = [[0, 0]];
  let y = 0, z = 0;
  m.age = 0.8;
  for (let f = 0; f < flights; f++) {
    const n = f === flights - 1 ? count - per * (flights - 1) : per, dy = rise / count, dz = climb / count;
    m.style(layer, tint);
    if (lod) {
      m.shade(0.8).face([-half, y, z], [half, y, z], [half, y + dy * n, z - dz * n], [-half, y + dy * n, z - dz * n], 0, 0, width, n * dz);
      y += dy * n; z -= dz * n;
    } else for (let i = 0; i < n; i++) {
      m.shade(0.72, 0.5).front(-half, y, half, y + dy, z);
      m.shade(1).top(-half, z - dz, half, z, y + dy);
      y += dy; z -= dz;
    }
    line.push([z, y]);
    if (f < flights - 1) { m.shade(1).top(-half, z - flat, half, z, y); z -= flat; line.push([z, y]); }
  }
  // Cheek walls both sides, down into the hill.
  for (const s of [-1, 1]) for (let i = 1; i < line.length; i++) {
    const [z0, y0] = line[i - 1], [z1, y1] = line[i], up = 0.34, low = (q, base) => Math.min(base - 0.4, (ground ? ground(q) : 0) - 0.6);
    const x0 = s > 0 ? half : -half - cheek, x1 = x0 + cheek;
    m.style(L.stone, 0xa39d91).shade(0.9, 0.7);
    m.face([x1, low(z0, y0), z0], [x1, low(z1, y1), z1], [x1, y1 + up, z1], [x1, y0 + up, z0]);
    m.face([x0, low(z1, y1), z1], [x0, low(z0, y0), z0], [x0, y0 + up, z0], [x0, y1 + up, z1]);
    m.style(L.granite, 0xbab6aa).shade(0.95).face([x0, y0 + up, z0], [x1, y0 + up, z0], [x1, y1 + up, z1], [x0, y1 + up, z1]);
    if (i === 1) m.front(x0, low(0, 0), x1, up, 0);
  }
  if (rail) {
    m.style(L.paint, 0x9ca3a3, 0.4);
    for (let i = 1; i < line.length; i++) {
      const [z0, y0] = line[i - 1], [z1, y1] = line[i];
      m.tube([0, y0 + 0.85, z0], [0, y1 + 0.85, z1], 0.024, lod ? 3 : 6);
      if (!lod) { const n = Math.max(1, Math.round(Math.abs(z1 - z0) / 1.8)); for (let k = 0; k < n; k++) { const t = k / n; m.tube([0, y0 + (y1 - y0) * t - 0.05, z0 + (z1 - z0) * t], [0, y0 + (y1 - y0) * t + 0.85, z0 + (z1 - z0) * t], 0.02, 5); } }
    }
  }
  return line; // [z, y] of every break
}
