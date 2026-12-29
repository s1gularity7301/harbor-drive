// Growing geometry for everything the town is made of. One material draws it all,
// so a mesher holds one cell of houses, poles, walls and clutter as a single mesh.
//
// Local axes of the current frame: x along a front, y up, z out towards the viewer.
// UVs are metres (the shader divides by each layer's tile size), except on signs,
// which carry atlas coordinates, and on glass, which measures from the window.
import * as THREE from 'three';
import { L, S } from './layers.js';
import { roomLight } from './evening.js';

export { L, S };
// The largest texture coordinate a vertex can hold: parts of the atlas, metres on the rest.
export const REACH = { sign: 1, glass: 8, wall: 64 };

export class Mesher {
  constructor(capacity = 2048) {
    this.capacity = 0;
    // Everything is set from the start, and to a fraction what may hold one later: vertex()
    // is three times as fast as long as all meshers look the same to the engine.
    this.uo = this.vo = this.r = this.g = this.b = this.gloss = this.glow = this.age = this.ao = this.low = 0.5;
    this.thrift = false; // the medium tier: rounder things get fewer sides, small bevels none
    this.boards = false; // lapped boards stand out from the wall
    this.beads = 0;      // gloss of pictures; a sign that throws headlights back
    this.glass = null;   // meshers for panes and for leaves, drawn with materials of their own
    this.leaves = null;
    this.paired = false; // the distant look of something that also has a close one, and must match it
    this.count = 0;
    this.grow(capacity);
    this.index = new Uint32Array(capacity * 2);
    this.indexCount = 0;
    this.stack = [];
    this.reset();
  }

  reset() {
    this.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
    this.uo = 0;
    this.vo = 0;
    this.style(L.plaster, 0xffffff);
    this.age = 0.4;
    return this;
  }

  grow(capacity) {
    const n = Math.max(capacity, this.capacity * 2);
    const wider = (old, Type, size) => {
      const next = new Type(n * size);
      if (old) next.set(old.subarray(0, this.count * size));
      return next;
    };
    this.P = wider(this.P, Float32Array, 3);
    this.N = wider(this.N, Int8Array, 4);
    this.U = wider(this.U, Float32Array, 2);
    this.T = wider(this.T, Uint8Array, 4);
    this.E = wider(this.E, Uint8Array, 4);
    this.capacity = n;
  }

  // ---- state -------------------------------------------------------------
  style(layer, tint = 0xffffff, gloss = 0, glow = 0) {
    this.layer = layer;
    this.r = (tint >> 16) & 255;
    this.g = (tint >> 8) & 255;
    this.b = tint & 255;
    this.gloss = gloss * 255;
    this.glow = glow * 64; // 0..4
    this.ao = this.low = 255;
    return this;
  }

  // Sky seen by the surface, 0..1; `low` applies to the lower edge of upright faces.
  shade(ao, low = ao) {
    this.ao = ao * 255;
    this.low = low * 255;
    return this;
  }

  push(x = 0, y = 0, z = 0, yaw = 0) {
    this.stack.push(this.m.slice());
    if (x || y || z || yaw) this.move(x, y, z, yaw);
    return this;
  }

  pop() {
    this.m = this.stack.pop();
    return this;
  }

  // Compose with a turn about +y by yaw, then a shift, in the current frame.
  move(x, y, z, yaw = 0) {
    const m = this.m;
    m[3] += m[0] * x + m[1] * y + m[2] * z;
    m[7] += m[4] * x + m[5] * y + m[6] * z;
    m[11] += m[8] * x + m[9] * y + m[10] * z;
    if (yaw) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (let r = 0; r < 12; r += 4) {
        const a = m[r], b = m[r + 2];
        m[r] = a * c - b * s;
        m[r + 2] = a * s + b * c;
      }
    }
    return this;
  }

  // Lean: turn about x (pitch) or z (roll).
  pitch(a) {
    const m = this.m, c = Math.cos(a), s = Math.sin(a);
    for (let r = 0; r < 12; r += 4) { const p = m[r + 1], q = m[r + 2]; m[r + 1] = p * c + q * s; m[r + 2] = q * c - p * s; }
    return this;
  }

  roll(a) {
    const m = this.m, c = Math.cos(a), s = Math.sin(a);
    for (let r = 0; r < 12; r += 4) { const p = m[r], q = m[r + 1]; m[r] = p * c + q * s; m[r + 1] = q * c - p * s; }
    return this;
  }

  scale(k) {
    const m = this.m;
    for (let r = 0; r < 12; r += 4) { m[r] *= k; m[r + 1] *= k; m[r + 2] *= k; }
    return this;
  }

  world(x, y, z) {
    const m = this.m;
    return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
  }

  // ---- writing -----------------------------------------------------------
  vertex(x, y, z, nx, ny, nz, u, v, ao = this.ao) {
    if (this.count >= this.capacity) this.grow(this.count + 1);
    const i = this.count++, { m, P, N, U, T, E } = this, p = i * 3, q = i * 4;
    const m0 = m[0], m1 = m[1], m2 = m[2], m4 = m[4], m5 = m[5], m6 = m[6], m8 = m[8], m9 = m[9], m10 = m[10];
    P[p] = m0 * x + m1 * y + m2 * z + m[3];
    P[p + 1] = m4 * x + m5 * y + m6 * z + m[7];
    P[p + 2] = m8 * x + m9 * y + m10 * z + m[11];
    const a = m0 * nx + m1 * ny + m2 * nz, b = m4 * nx + m5 * ny + m6 * nz, c = m8 * nx + m9 * ny + m10 * nz;
    const k = 127 / (Math.sqrt(a * a + b * b + c * c) || 1);
    N[q] = a * k; N[q + 1] = b * k; N[q + 2] = c * k;
    U[i * 2] = u + this.uo;
    U[i * 2 + 1] = v + this.vo;
    T[q] = this.r; T[q + 1] = this.g; T[q + 2] = this.b; T[q + 3] = this.layer;
    E[q] = ao; E[q + 1] = this.glow; E[q + 2] = this.age * 255; E[q + 3] = this.gloss;
    return i;
  }

  tri(a, b, c) {
    if (this.indexCount + 3 > this.index.length) {
      const next = new Uint32Array(this.index.length * 2);
      next.set(this.index);
      this.index = next;
    }
    const n = this.indexCount;
    this.index[n] = a; this.index[n + 1] = b; this.index[n + 2] = c;
    this.indexCount = n + 3;
  }

  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  // ---- axis-aligned faces ------------------------------------------------
  front(x0, y0, x1, y1, z) {
    const i = this.vertex(x0, y0, z, 0, 0, 1, x0, y0, this.low);
    this.vertex(x1, y0, z, 0, 0, 1, x1, y0, this.low);
    this.vertex(x1, y1, z, 0, 0, 1, x1, y1);
    this.vertex(x0, y1, z, 0, 0, 1, x0, y1);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  back(x0, y0, x1, y1, z) {
    const i = this.vertex(x1, y0, z, 0, 0, -1, -x1, y0, this.low);
    this.vertex(x0, y0, z, 0, 0, -1, -x0, y0, this.low);
    this.vertex(x0, y1, z, 0, 0, -1, -x0, y1);
    this.vertex(x1, y1, z, 0, 0, -1, -x1, y1);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  right(z0, y0, z1, y1, x) {
    const i = this.vertex(x, y0, z1, 1, 0, 0, -z1, y0, this.low);
    this.vertex(x, y0, z0, 1, 0, 0, -z0, y0, this.low);
    this.vertex(x, y1, z0, 1, 0, 0, -z0, y1);
    this.vertex(x, y1, z1, 1, 0, 0, -z1, y1);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  left(z0, y0, z1, y1, x) {
    const i = this.vertex(x, y0, z0, -1, 0, 0, z0, y0, this.low);
    this.vertex(x, y0, z1, -1, 0, 0, z1, y0, this.low);
    this.vertex(x, y1, z1, -1, 0, 0, z1, y1);
    this.vertex(x, y1, z0, -1, 0, 0, z0, y1);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  top(x0, z0, x1, z1, y) {
    const i = this.vertex(x0, y, z1, 0, 1, 0, x0, -z1);
    this.vertex(x1, y, z1, 0, 1, 0, x1, -z1);
    this.vertex(x1, y, z0, 0, 1, 0, x1, -z0);
    this.vertex(x0, y, z0, 0, 1, 0, x0, -z0);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  bottom(x0, z0, x1, z1, y) {
    const i = this.vertex(x0, y, z0, 0, -1, 0, x0, z0, this.low);
    this.vertex(x1, y, z0, 0, -1, 0, x1, z0, this.low);
    this.vertex(x1, y, z1, 0, -1, 0, x1, z1, this.low);
    this.vertex(x0, y, z1, 0, -1, 0, x0, z1, this.low);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  box(x0, y0, z0, x1, y1, z1, skip = 0) {
    if (!(skip & 16)) this.front(x0, y0, x1, y1, z1);
    if (!(skip & 32)) this.back(x0, y0, x1, y1, z0);
    if (!(skip & 1)) this.right(z0, y0, z1, y1, x1);
    if (!(skip & 2)) this.left(z0, y0, z1, y1, x0);
    if (!(skip & 4)) this.top(x0, z0, x1, z1, y1);
    if (!(skip & 8)) this.bottom(x0, z0, x1, z1, y0);
  }

  // ---- free shapes -------------------------------------------------------
  // Flat quad from four corners, counter-clockwise from outside. `us`: u0, v0, u1, v1.
  face(a, b, c, d, u0, v0, u1, v1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (u0 === undefined) { u0 = v0 = 0; u1 = Math.hypot(ux, uy, uz); v1 = Math.hypot(vx, vy, vz); }
    const i = this.vertex(a[0], a[1], a[2], nx, ny, nz, u0, v0, this.low);
    this.vertex(b[0], b[1], b[2], nx, ny, nz, u1, v0, this.low);
    this.vertex(c[0], c[1], c[2], nx, ny, nz, u1, v1);
    this.vertex(d[0], d[1], d[2], nx, ny, nz, u0, v1);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  triangle(a, b, c, uv = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const t = uv ?? [a[0] + a[2], a[1], b[0] + b[2], b[1], c[0] + c[2], c[1]];
    const i = this.vertex(a[0], a[1], a[2], nx, ny, nz, t[0], t[1]);
    this.vertex(b[0], b[1], b[2], nx, ny, nz, t[2], t[3]);
    this.vertex(c[0], c[1], c[2], nx, ny, nz, t[4], t[5]);
    this.tri(i, i + 1, i + 2);
  }

  about(sides, least = 8) { return this.thrift && sides > least ? Math.max(least, Math.round(sides * 0.7)) : sides; }

  // Upright round body from (radius, height) pairs, smooth between them.
  lathe(x, z, profile, sides = 8, cap = true) {
    // The picture is as wide on every ring and as long as the outline, so that it neither
    // shears nor stretches where the body flares.
    sides = this.about(sides);
    let before = -1, walk = profile[0][1];
    const wide = profile.reduce((sum, q) => sum + q[0], 0) / profile.length;
    for (let k = 0; k < profile.length; k++) {
      if (k) walk += Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]);
      const [r, y] = profile[k], a = profile[Math.max(0, k - 1)], b = profile[Math.min(profile.length - 1, k + 1)];
      const slope = b[1] === a[1] ? (b[0] < a[0] ? 1 : -1) * 9 : (a[0] - b[0]) / (b[1] - a[1]);
      const start = this.count;
      for (let i = 0; i <= sides; i++) {
        const t = (i / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        this.vertex(x + c * r, y, z - s * r, c, slope, -s, t * Math.max(wide, 0.05), walk);
      }
      if (before >= 0) for (let i = 0; i < sides; i++) this.quad(before + i, before + i + 1, start + i + 1, start + i);
      before = start;
    }
    const [r, y] = profile[profile.length - 1];
    if (cap && r > 0.004) this.disc(x, y, z, r, sides);
  }

  cylinder(x, y0, z, r0, y1, r1 = r0, sides = 8, cap = true) {
    this.lathe(x, z, [[r0, y0], [r1, y1]], sides, cap);
  }

  disc(x, y, z, r, sides = 8, up = 1) {
    const m = this.vertex(x, y, z, 0, up, 0, 0, 0);
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2, c = Math.cos(t) * r, s = -Math.sin(t) * r * up;
      this.vertex(x + c, y, z + s, 0, up, 0, c, s);
    }
    for (let i = 0; i < sides; i++) this.tri(m, m + 1 + i, m + 2 + i);
  }

  // Disc facing +z.
  plate(x, y, z, r, sides = 8, rect = null) {
    const at = (c, s) => (rect ? [rect[0] + (rect[2] - rect[0]) * (0.5 + 0.5 * c), rect[1] + (rect[3] - rect[1]) * (0.5 + 0.5 * s)] : [c * r, s * r]);
    const uo = this.uo, vo = this.vo;
    if (rect) this.uo = this.vo = 0;
    const m = this.vertex(x, y, z, 0, 0, 1, ...at(0, 0));
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      this.vertex(x + c * r, y + s * r, z, 0, 0, 1, ...at(c, s));
    }
    for (let i = 0; i < sides; i++) this.tri(m, m + 1 + i, m + 2 + i);
    this.uo = uo; this.vo = vo;
  }

  // Round bar between two points.
  tube(a, b, r, sides = 5, r2 = r) {
    sides = this.about(sides, 5);
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return;
    dx /= len; dy /= len; dz /= len;
    // Two axes square to the bar.
    let px, py, pz;
    if (Math.abs(dy) < 0.9) { px = dz; py = 0; pz = -dx; } else { px = 0; py = -dz; pz = dy; }
    const k = 1 / Math.hypot(px, py, pz);
    px *= k; py *= k; pz *= k;
    const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
    const start = this.count;
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const nx = px * c + qx * s, ny = py * c + qy * s, nz = pz * c + qz * s;
      this.vertex(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, t * r, 0);
      this.vertex(b[0] + nx * r2, b[1] + ny * r2, b[2] + nz * r2, nx, ny, nz, t * r, len);
    }
    for (let i = 0; i < sides; i++) this.quad(start + i * 2, start + i * 2 + 2, start + i * 2 + 3, start + i * 2 + 1);
  }

  path(points, r, sides = 5) {
    for (let i = 1; i < points.length; i++) this.tube(points[i - 1], points[i], r, sides);
  }

  // Ring in the xy plane (tyres, mirrors, wheel rims).
  ring(x, y, z, R, r, sides = 14, tube = 5) {
    sides = this.about(sides, 12); tube = this.about(tube, 4);
    const start = this.count;
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      for (let k = 0; k <= tube; k++) {
        const a = (k / tube) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        this.vertex(x + c * (R + r * ca), y + s * (R + r * ca), z + r * sa, c * ca, s * ca, sa, t * R, a * r);
      }
    }
    const w = tube + 1;
    for (let i = 0; i < sides; i++) for (let k = 0; k < tube; k++) this.quad(start + i * w + k, start + (i + 1) * w + k, start + (i + 1) * w + k + 1, start + i * w + k + 1);
  }

  // Squashed ball, for lanterns, shrubs and knobs.
  ball(x, y, z, rx, ry, rz, sides = 8, rows = 5) {
    sides = this.about(sides, 6); rows = this.about(rows, 4);
    let before = -1;
    for (let j = 0; j <= rows; j++) {
      const b = (j / rows - 0.5) * Math.PI, cb = Math.cos(b), sb = Math.sin(b), start = this.count;
      for (let i = 0; i <= sides; i++) {
        const t = (i / sides) * Math.PI * 2, c = Math.cos(t) * cb, s = -Math.sin(t) * cb;
        this.vertex(x + c * rx, y + sb * ry, z + s * rz, c / rx, sb / ry, s / rz, (i / sides) * 6.28 * rx, (j / rows) * 3.14 * ry);
      }
      if (before >= 0) for (let i = 0; i < sides; i++) this.quad(before + i, before + i + 1, start + i + 1, start + i);
      before = start;
    }
  }

  // Outline given as (z, y) pairs in either direction, pushed out from x0 to x1.
  extrude(points, x0, x1, { caps = true, sides = true, inset = 0 } = {}) {
    const n = points.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const a = points[i], b = points[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const ring = area < 0 ? points.slice().reverse() : points; // counter-clockwise in (z, y)
    if (sides) {
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n];
        // Outward normal of a counter-clockwise edge in (z, y).
        const nz = b[1] - a[1], ny = -(b[0] - a[0]), len = Math.hypot(nz, ny) || 1;
        const s = this.vertex(x0, a[1], a[0], 0, ny, nz, x0, 0);
        this.vertex(x1, a[1], a[0], 0, ny, nz, x1, 0);
        this.vertex(x1, b[1], b[0], 0, ny, nz, x1, len);
        this.vertex(x0, b[1], b[0], 0, ny, nz, x0, len);
        this.quad(s, s + 1, s + 2, s + 3);
      }
    }
    if (caps) {
      const shape = ring.map(([z, y]) => new THREE.Vector2(z, y));
      const tris = THREE.ShapeUtils.triangulateShape(shape, []);
      for (const [x, sign] of [[x1 + inset, 1], [x0 - inset, -1]]) {
        const s = this.count;
        for (const [z, y] of ring) this.vertex(x, y, z, sign, 0, 0, -z * sign, y);
        for (const [a, b, c] of tris) if (sign > 0) this.tri(s + a, s + c, s + b); else this.tri(s + a, s + b, s + c);
      }
    }
  }

  // ---- signs and glass -----------------------------------------------------
  // Atlas picture on a face looking along +z.
  picture(rect, x0, y0, x1, y1, z, glow = 0, tint = 0xffffff) {
    const { uo, vo, age } = this;
    this.uo = this.vo = 0;
    this.style(L.sign, tint, this.beads, glow);
    const i = this.vertex(x0, y0, z, 0, 0, 1, rect[0], rect[1]);
    this.vertex(x1, y0, z, 0, 0, 1, rect[2], rect[1]);
    this.vertex(x1, y1, z, 0, 0, 1, rect[2], rect[3]);
    this.vertex(x0, y1, z, 0, 0, 1, rect[0], rect[3]);
    this.quad(i, i + 1, i + 2, i + 3);
    this.uo = uo; this.vo = vo; this.age = age;
  }

  // The same picture seen from both sides of a thin board.
  board(rect, x0, y0, x1, y1, z, thick, edge = 0xd8d8d2, glow = 0) {
    this.style(L.paint, edge, 0.2);
    this.box(x0, y0, z - thick, x1, y1, z, S.front | S.back);
    this.picture(rect, x0, y0, x1, y1, z, glow);
    this.push(0, 0, 2 * z - thick, Math.PI);
    this.picture(rect, -x1, y0, -x0, y1, z, glow);
    this.pop();
  }

  // Pane with a room behind it. `kind` picks what stands behind the glass, `light`
  // how brightly the room is lit, `floor` is the storey's floor height here.
  pane(x0, y0, x1, y1, z, { kind = 1, light = 0, hue = 0.5, seed = 0.5, floor = 0, cx = (x0 + x1) / 2, half = (x1 - x0) / 2 } = {}) {
    const { uo, vo, age, ao, low } = this;
    light = roomLight(light, seed);
    this.uo = this.vo = 0;
    this.layer = L.glass;
    this.r = Math.min(255, half * 64); this.g = hue * 255; this.b = seed * 255;
    this.glow = light * 64; this.gloss = kind; this.age = Math.min(1, Math.max(0, (y1 - floor) / 4)); // where the glass ends, for what hangs there
    const i = this.vertex(x0, y0, z, 0, 0, 1, x0 - cx, y0 - floor, ao);
    this.vertex(x1, y0, z, 0, 0, 1, x1 - cx, y0 - floor, ao);
    this.vertex(x1, y1, z, 0, 0, 1, x1 - cx, y1 - floor, ao);
    this.vertex(x0, y1, z, 0, 0, 1, x0 - cx, y1 - floor, ao);
    this.quad(i, i + 1, i + 2, i + 3);
    this.uo = uo; this.vo = vo; this.age = age; this.ao = ao; this.low = low;
  }

  get triangles() { return this.indexCount / 3; }
  get empty() { return this.indexCount === 0; }

  // Texture coordinates go out as 16 bits, a third of a millimetre for windows and two for
  // walls; the material multiplies them by the same REACH again.
  geometry(positionsOnly = false) {
    const g = new THREE.BufferGeometry(), n = this.count;
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3));
    if (!positionsOnly) {
      g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 4), 4, true));
      const uv = new Int16Array(n * 2), { U, T } = this;
      for (let i = 0; i < n; i++) { const layer = T[i * 4 + 3], k = 32767 / (layer === L.sign ? REACH.sign : layer === L.glass ? REACH.glass : REACH.wall); uv[i * 2] = Math.round(U[i * 2] * k); uv[i * 2 + 1] = Math.round(U[i * 2 + 1] * k); }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
      g.setAttribute('tint', new THREE.BufferAttribute(this.T.slice(0, n * 4), 4, true));
      g.setAttribute('extra', new THREE.BufferAttribute(this.E.slice(0, n * 4), 4, true));
    }
    const Index = n > 65535 ? Uint32Array : Uint16Array;
    g.setIndex(new THREE.BufferAttribute(new Index(this.index.subarray(0, this.indexCount)), 1));
    // Box and sphere in one plain pass; three's own helpers are slow on this much.
    let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
    for (let i = 0, P = this.P, e = n * 3; i < e; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x < ax) ax = x; if (x > bx) bx = x;
      if (y < ay) ay = y; if (y > by) by = y;
      if (z < az) az = z; if (z > bz) bz = z;
    }
    g.boundingBox = new THREE.Box3(new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    return g;
  }
}
