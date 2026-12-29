// Growing geometry for everything in the harbour. All shapes share one vertex
// layout, so a whole stretch of quay ends up in a single draw call.
//   tint  rgb = sqrt of linear colour, a = texture layer
//   fx    x sky visibility, y wear, z glow / 8, w low four bits: slot (boats) or marine growth (rest);
   //        high four: radius of a thin bar in 2 mm steps, kept a pixel wide by the shader
import * as THREE from 'three';

export const LAYER = {
  PLAIN: 0, PAINT: 1, CORR: 2, GALV: 3, RUST: 4, WOOD: 5, CONCRETE: 6, NET: 7, ROPE: 8, TARP: 9,
  CRATE: 10, FOAM: 11, TILES: 12, RUBBER: 13, DECK: 14, GLASS: 15, SHUTTER: 16, FISH: 17, MESH: 18, SIGN: 19,
  CLOTH: 20, // woven and dull, lit through by the sun: the shader makes it out of TARP
};
// Metres covered by one repeat, [u, v].
export const TILE = [
  [2, 2], [2, 2], [1.216, 2.4], [1.5, 1.5], [1, 1], [1.2, 2.4], [3, 3], [0.9, 0.9], [0.16, 0.05], [2.4, 2.4],
  [1, 1], [1, 1], [1.2, 1.2], [0.6, 0.6], [1, 1], [1, 1], [1, 1], [0.9, 0.9], [0.8, 0.8], [1, 1], [2.4, 2.4],
];

const colours = new Map();
// '#rrggbb' to bytes holding the square root of the linear value.
export function shade(hex) {
  let c = colours.get(hex);
  if (c) return c;
  c = [1, 3, 5].map((i) => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255;
    return Math.round(Math.sqrt(s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * 255);
  });
  colours.set(hex, c);
  return c;
}

// The same description of a thing is built in several grades, for near and far and for
// weak computers.
//   round  share of the sides round shapes keep     bar    thinnest bar worth drawing, radius in m
//   speck  smallest flat piece worth drawing, m2    cloth  share of the steps in curved sheets
//   least  only the outline counts: boats and racks are built from a few boxes
//   plain  no bevels, no undersides, straight lines instead of gentle curves, off by `slack` m
export const GRADES = {
  high: { round: 1, bar: 0, speck: 0, cloth: 1 },
  medium: { round: 0.6, bar: 0.0085, speck: 0.002, cloth: 0.6 },
  mid: { round: 0.36, bar: 0.014, speck: 0.007, cloth: 0.6 },
  far: { round: 0.5, bar: 0.021, speck: 0.012, cloth: 0.42, plain: true, slack: 0.03 },
  low: { round: 0.45, bar: 0.026, speck: 0.022, cloth: 0.34, plain: true, slack: 0.045 },
  lite: { round: 0.34, bar: 0.05, speck: 0.13, cloth: 0.2, plain: true, slack: 0.13, least: true },
};

// Leaves out points that lie within `slack` of a straight line between their neighbours.
function thinned(points, slack) {
  const keep = new Uint8Array(points.length), last = points.length - 1, n = points[0].length > 2 && typeof points[0][2] === 'number' ? 3 : 2;
  keep[0] = keep[last] = 1;
  const split = (a, b) => {
    if (b - a < 2) return;
    const p = points[a], q = points[b];
    let far = slack, at = -1, dd = 0;
    for (let c = 0; c < n; c++) dd += (q[c] - p[c]) ** 2;
    for (let i = a + 1; i < b; i++) {
      let dot = 0, d2 = 0;
      for (let c = 0; c < n; c++) { const v = points[i][c] - p[c]; dot += v * (q[c] - p[c]); d2 += v * v; }
      const d = Math.sqrt(Math.max(0, d2 - (dd > 1e-9 ? (dot * dot) / dd : 0)));
      if (d > far) { far = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; split(a, at); split(at, b); }
  };
  split(0, last);
  return points.filter((_, i) => keep[i]);
}

// Cosines and sines of a full turn in so many steps: [c0, s0, c1, s1, ...].
const turns = new Map();
function circle(sides) {
  let t = turns.get(sides);
  if (!t) { t = arc(sides, Math.PI * 2, 0); turns.set(sides, t); }
  return t;
}
function arc(sides, turn, from) {
  const t = new Float64Array((sides + 1) * 2);
  for (let i = 0; i <= sides; i++) { const a = from + (i / sides) * turn; t[i * 2] = Math.cos(a); t[i * 2 + 1] = Math.sin(a); }
  return t;
}

const grow = (a, n) => { const b = new a.constructor(Math.max(n, a.length * 2)); b.set(a); return b; };

export class Kit {
  constructor(vertices = 8192, grade = 'high', indices = vertices * 2) {
    this.P = new Float32Array(vertices * 3);
    this.N = new Int16Array(vertices * 3);
    this.U = new Float32Array(vertices * 2);
    this.T = new Uint32Array(vertices); // four bytes each, see the top
    this.F = new Uint32Array(vertices);
    this.I = new Uint32Array(indices);
    this.J = new Uint32Array(256);
    this.m = new Float64Array(12);
    this.stack = Array.from({ length: 12 }, () => new Float64Array(12));
    this.clean(grade);
  }
  // Empty again, for the next thing to be built in the same memory.
  clean(grade) {
    this.grade = GRADES[grade]; this.plain = !!this.grade.plain; this.least = !!this.grade.least;
    this.boards = null; // another kit for lettering, where one material cannot draw both
    this.count = 0; this.used = 0; this.casting = 0;
    this.toProxy = false;
    this.m.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]); this.deep = 0;
    this.rgb = [255, 255, 255];
    this.layer = 0; this.sky = 255; this.worn = 76; this.lit = 0; this.slot = 0; this.thin = 0;
    this.fit = false; this.fewest = 0;
    this.known = null; // the bounds, where somebody has worked them out
    return this;
  }

  // --- Style -------------------------------------------------------------
  use(layer, colour = '#ffffff', wear = 0.3, glow = 0) {
    this.layer = !this.plain ? layer : layer === LAYER.MESH ? LAYER.NET : layer === LAYER.CLOTH ? LAYER.TARP : layer; // no see-through nets there
    this.rgb = shade(colour);
    // Wear of 0 means polished, which rust never is.
    this.worn = Math.round((layer === LAYER.RUST ? Math.max(wear, 0.06) : wear) * 255);
    this.lit = Math.round(Math.min(glow, 8) * 31.875);
    this.slot = 0;
    return this;
  }
  // Colour taken per boat from the palette, slot 1..14; 15 is the name plate.
  paletted(slot, layer = LAYER.PLAIN, wear = 0.3) { this.use(layer, '#ffffff', wear); this.slot = slot; return this; }
  marine(amount = 1) { this.slot = Math.round(amount * 15); return this; }
  open(sky) { this.sky = Math.round(sky * 255); return this; }

  // --- Transform ---------------------------------------------------------
  // Builds something small that must not lose its little faces on weak computers.
  whole(build) { const { grade } = this; if (grade.speck) this.grade = { ...grade, speck: 0, bar: 0 }; build(this); this.grade = grade; return this; }
  push() {
    if (this.deep === this.stack.length) this.stack.push(new Float64Array(12));
    this.stack[this.deep++].set(this.m);
    return this;
  }
  pop() { this.m.set(this.stack[--this.deep]); return this; }
  move(x, y, z) {
    const m = this.m;
    m[3] += m[0] * x + m[1] * y + m[2] * z;
    m[7] += m[4] * x + m[5] * y + m[6] * z;
    m[11] += m[8] * x + m[9] * y + m[10] * z;
    return this;
  }
  mix(i, j, a) {
    const m = this.m, c = Math.cos(a), s = Math.sin(a);
    for (let r = 0; r < 12; r += 4) {
      const p = m[r + i], q = m[r + j];
      m[r + i] = p * c + q * s; m[r + j] = q * c - p * s;
    }
    return this;
  }
  yaw(a) { return this.mix(2, 0, a); }   // +z turns towards +x
  pitch(a) { return this.mix(1, 2, a); } // +y turns towards +z
  roll(a) { return this.mix(0, 1, a); }  // +x turns towards +y
  size(x, y = x, z = x) {
    const m = this.m;
    for (let r = 0; r < 12; r += 4) { m[r] *= x; m[r + 1] *= y; m[r + 2] *= z; }
    return this;
  }
  at(x, y, z, yaw, build) { this.push().move(x, y, z).yaw(yaw); build(this); return this.pop(); }
  // Simple shapes that only the shadow passes draw, in place of the real mesh.
  proxy(build) { const was = this.toProxy; this.toProxy = true; build(this); this.toProxy = was; return this; }
  world(x, y, z) {
    const m = this.m;
    return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
  }

  // --- Raw geometry ------------------------------------------------------
  vert(x, y, z, nx, ny, nz, u = 0, v = 0) {
    const i = this.count++;
    if (i >= this.T.length) {
      const n = i * 2 + 8;
      this.P = grow(this.P, n * 3); this.N = grow(this.N, n * 3); this.U = grow(this.U, n * 2);
      this.T = grow(this.T, n); this.F = grow(this.F, n);
    }
    const { m, P, N, U, rgb } = this, a = i * 3;
    P[a] = m[0] * x + m[1] * y + m[2] * z + m[3];
    P[a + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
    P[a + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    const X = m[0] * nx + m[1] * ny + m[2] * nz, Z = m[8] * nx + m[9] * ny + m[10] * nz;
    let Y = m[4] * nx + m[5] * ny + m[6] * nz, l = X * X + Y * Y + Z * Z;
    if (!(l > 1e-14)) { Y = 1; l = 1; } // never a zero normal: it would turn into NaN
    const k = 32767 / Math.sqrt(l);
    N[a] = X * k; N[a + 1] = Y * k; N[a + 2] = Z * k;
    U[i * 2] = u; U[i * 2 + 1] = v;
    this.T[i] = rgb[0] | (rgb[1] << 8) | (rgb[2] << 16) | (this.layer << 24);
    this.F[i] = this.sky | ((this.worn & 255) << 8) | (this.lit << 16) | ((this.slot | (this.thin << 4)) << 24);
    return i;
  }

  // Which way round a, b, c has to go for its front to agree with the normals.
  facing(a, b, c) {
    const { P, N } = this;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    const vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    const nx = N[a * 3] + N[b * 3] + N[c * 3], ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    return (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
  }
  emit(a, b, c) {
    if (this.toProxy) {
      if (this.casting + 3 > this.J.length) this.J = grow(this.J, this.casting + 3);
      this.J[this.casting++] = a; this.J[this.casting++] = b; this.J[this.casting++] = c;
      return;
    }
    if (this.used + 3 > this.I.length) this.I = grow(this.I, this.used + 3);
    this.I[this.used++] = a; this.I[this.used++] = b; this.I[this.used++] = c;
  }
  tri(a, b, c) { if (this.facing(a, b, c) >= 0) this.emit(a, b, c); else this.emit(a, c, b); }
  quad(a, b, c, d) {
    const f = this.facing(a, b, c), g = Math.abs(f) > 1e-9 ? f : this.facing(a, c, d);
    if (g >= 0) { this.emit(a, b, c); this.emit(a, c, d); } else { this.emit(a, c, b); this.emit(a, d, c); }
  }

  // For shapes that know which way their faces look: +1, or -1 where the transform mirrors.
  get hand() { const { m } = this; return m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]) < 0 ? -1 : 1; }
  plate(front, a, b, c, d) {
    if (front) { this.emit(a, b, c); this.emit(a, c, d); } else { this.emit(a, c, b); this.emit(a, d, c); }
  }

  // --- Shapes ------------------------------------------------------------
  // Sides a round shape of radius r gets when the full version has n.
  sides(n, r) {
    const { round } = this.grade;
    if (round === 1) return n;
    if (!this.plain) return n > 5 ? Math.max(5, Math.round(n * round)) : n;
    return Math.min(n, Math.max(this.fewest ?? 0, r < 0.09 ? 3 : r < 0.2 ? 4 : r < 0.3 ? (round < 0.4 ? 4 : 5) : Math.max(5, Math.round(18 * round))));
  }
  // Flat quad, counter-clockwise from the front, in metres or fitted 0..1.
  face(p, q, r, s, uv = null) {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = s[0] - p[0], vy = s[1] - p[1], vz = s[2] - p[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < this.grade.speck * this.grade.speck && !this.toProxy) return this;
    const t = TILE[this.layer];
    const [u0, v0, u1, v1] = uv ?? (this.fit ? [0, 0, 1, 1] : [0, 0, Math.hypot(ux, uy, uz) / t[0], Math.hypot(vx, vy, vz) / t[1]]);
    const i = this.vert(p[0], p[1], p[2], nx, ny, nz, u0, v0);
    this.vert(q[0], q[1], q[2], nx, ny, nz, u1, v0);
    this.vert(r[0], r[1], r[2], nx, ny, nz, u1, v1);
    this.vert(s[0], s[1], s[2], nx, ny, nz, u0, v1);
    this.quad(i, i + 1, i + 2, i + 3);
    return this;
  }

  // Box by centre and half sizes. skip: any of x X y Y z Z (capital = plus side).
  box(cx, cy, cz, hx, hy, hz, skip = '') {
    if (!this.toProxy) {
      const { bar } = this.grade;
      if (bar && (hx < bar) + (hy < bar) + (hz < bar) > 1) return this;
      // Nobody sees the underside, but for a roof.
      if (this.plain && hx * hz < 1.5 && !skip.includes('y')) skip += 'y';
    }
    const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
    if (!skip.includes('Z')) this.side(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, hx, hy);
    if (!skip.includes('z')) this.side(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, hx, hy);
    if (!skip.includes('X')) this.side(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, hz, hy);
    if (!skip.includes('x')) this.side(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, hz, hy);
    if (!skip.includes('Y')) this.side(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0, hx, hz);
    if (!skip.includes('y')) this.side(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0, hx, hz);
    return this;
  }
  // One side of a box, without the detour through arrays: there are ten thousands of them.
  side(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, hu, hv) {
    if (4 * hu * hv < this.grade.speck && !this.toProxy) return;
    const t = TILE[this.layer], u = this.fit ? 1 : (2 * hu) / t[0], v = this.fit ? 1 : (2 * hv) / t[1];
    const i = this.vert(ax, ay, az, nx, ny, nz, 0, 0);
    this.vert(bx, by, bz, nx, ny, nz, u, 0); this.vert(cx, cy, cz, nx, ny, nz, u, v); this.vert(dx, dy, dz, nx, ny, nz, 0, v);
    this.quad(i, i + 1, i + 2, i + 3);
  }

  // Box with softened edges: 24 vertices whose shared normals round the bevel.
  rbox(cx, cy, cz, hx, hy, hz, r = 0.03) {
    if (this.plain || (this.grade.round < 1 && Math.max(hx, hy, hz) < 0.16)) return this.box(cx, cy, cz, hx, hy, hz);
    r = Math.min(r, hx * 0.98, hy * 0.98, hz * 0.98);
    const t = TILE[this.layer], h = [hx, hy, hz], id = [];
    for (let axis = 0; axis < 3; axis++) {
      const a = (axis + 1) % 3, b = (axis + 2) % 3;
      for (let c = 0; c < 8; c++) {
        const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1];
        const p = [0, 0, 0], n = [0, 0, 0];
        p[axis] = s[axis] * h[axis]; p[a] = s[a] * (h[a] - r); p[b] = s[b] * (h[b] - r);
        n[axis] = s[axis];
        const u = axis === 1 ? p[0] : axis === 0 ? p[2] : p[0], v = axis === 1 ? p[2] : p[1];
        const U = this.fit ? u / (2 * (axis === 0 ? hz : hx)) + 0.5 : (u + (axis === 0 ? hz : hx)) / t[0], V = this.fit ? v / (2 * (axis === 1 ? hz : hy)) + 0.5 : (v + (axis === 1 ? hz : hy)) / t[1];
        id.push(this.vert(cx + p[0], cy + p[1], cz + p[2], n[0], n[1], n[2], U, V));
      }
    }
    const v = (axis, x, y, z) => id[axis * 8 + (x > 0 ? 1 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 4 : 0)];
    for (const s of [-1, 1]) {
      this.quad(v(0, s, -1, -1), v(0, s, 1, -1), v(0, s, 1, 1), v(0, s, -1, 1));
      this.quad(v(1, -1, s, -1), v(1, 1, s, -1), v(1, 1, s, 1), v(1, -1, s, 1));
      this.quad(v(2, -1, -1, s), v(2, 1, -1, s), v(2, 1, 1, s), v(2, -1, 1, s));
      for (const q of [-1, 1]) {
        this.quad(v(1, -1, s, q), v(1, 1, s, q), v(2, 1, s, q), v(2, -1, s, q));
        this.quad(v(0, s, -1, q), v(0, s, 1, q), v(2, s, 1, q), v(2, s, -1, q));
        this.quad(v(0, s, q, -1), v(0, s, q, 1), v(1, s, q, 1), v(1, s, q, -1));
        for (const w of [-1, 1]) this.tri(v(0, s, q, w), v(1, s, q, w), v(2, s, q, w));
      }
    }
    return this;
  }

  // Tapered cylinder between two points. caps: 0 none, 1 far end, 2 near end, 3 both.
  cyl(ax, ay, az, bx, by, bz, r0, r1 = r0, sides = 8, caps = 3) {
    if (!this.toProxy) {
      const r = Math.max(r0, r1);
      if (r < this.grade.bar) return this;
      sides = this.sides(sides, r);
      if (this.plain && (r < 0.12 || 3.14 * r * r < this.grade.speck)) caps = 0;
    }
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= len; dy /= len; dz /= len;
    // Two axes square to the cylinder.
    let ex, ey, ez;
    if (Math.abs(dy) > 0.9) { ex = 1; ey = 0; ez = 0; } else { ex = 0; ey = 1; ez = 0; }
    let ux = ey * dz - ez * dy, uy = ez * dx - ex * dz, uz = ex * dy - ey * dx;
    const k = 1 / Math.sqrt(ux * ux + uy * uy + uz * uz);
    ux *= k; uy *= k; uz *= k;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const t = TILE[this.layer], lean = (r0 - r1) / len, start = this.count;
    this.thin = Math.max(r0, r1) <= 0.031 ? Math.max(1, Math.round((r0 + r1) * 250)) : 0;
    const around = Math.max(1, Math.round((Math.PI * (r0 + r1)) / t[0]));
    const round = circle(sides), front = this.hand > 0;
    for (let i = 0; i <= sides; i++) {
      const c = round[i * 2], s = round[i * 2 + 1];
      const nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
      const u = this.fit ? i / sides : (i / sides) * around;
      this.vert(ax + nx * r0, ay + ny * r0, az + nz * r0, nx + dx * lean, ny + dy * lean, nz + dz * lean, u, 0);
      this.vert(bx + nx * r1, by + ny * r1, bz + nz * r1, nx + dx * lean, ny + dy * lean, nz + dz * lean, u, this.fit ? 1 : len / t[1]);
    }
    for (let i = 0; i < sides; i++) this.plate(front, start + i * 2, start + i * 2 + 2, start + i * 2 + 3, start + i * 2 + 1);
    this.thin = 0;
    for (let end = 1; end < 3; end++) {
      if (!(caps & end)) continue;
      const far = end === 1, x = far ? bx : ax, y = far ? by : ay, z = far ? bz : az, r = far ? r1 : r0, q = far ? 1 : -1;
      if (r < 1e-4) continue;
      const first = this.count;
      for (let i = 0; i < sides; i++) {
        const c = round[i * 2], s = round[i * 2 + 1];
        this.vert(x + (ux * c + vx * s) * r, y + (uy * c + vy * s) * r, z + (uz * c + vz * s) * r, dx * q, dy * q, dz * q, (c * r) / t[0] + 0.5, (s * r) / t[1] + 0.5);
      }
      for (let i = 1; i + 1 < sides; i++) this.tri(first, first + i, first + i + 1);
    }
    return this;
  }
  // Upright post from (x, y, z).
  post(x, y, z, r, h, sides = 8, caps = 1, top = r) { return this.cyl(x, y, z, x, y + h, z, r, top, sides, caps); }

  // Round bar through points: pipes, wires, ropes.
  tube(points, r, sides = 5, closed = false) {
    if (r < this.grade.bar) return this;
    if (this.plain) { sides = 3; if (!closed) points = thinned(points, this.grade.slack); }
    const n = points.length, t = TILE[this.layer], start = this.count;
    this.thin = r <= 0.031 ? Math.max(1, Math.round(r * 500)) : 0;
    let run = 0, px = 0, py = 1, pz = 0;
    const rows = closed ? n + 1 : n, round = circle(sides), wraps = Math.max(1, Math.round((6.283 * r) / t[1])), front = this.hand < 0;
    for (let i = 0; i < rows; i++) {
      const p = points[i % n];
      const a = closed ? points[(i + n - 1) % n] : points[Math.max(0, i - 1)], b = closed ? points[(i + 1) % n] : points[Math.min(n - 1, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const k = 1 / (Math.hypot(dx, dy, dz) || 1);
      dx *= k; dy *= k; dz *= k;
      if (i) { const q = points[(i - 1) % n]; run += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
      // Carry the frame along so the bar does not twist.
      if (i === 0 && Math.abs(dy) > 0.9) { px = 1; py = 0; }
      const dot = px * dx + py * dy + pz * dz;
      px -= dx * dot; py -= dy * dot; pz -= dz * dot;
      const l = 1 / (Math.hypot(px, py, pz) || 1);
      px *= l; py *= l; pz *= l;
      const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
      for (let j = 0; j <= sides; j++) {
        const c = round[j * 2], s = round[j * 2 + 1];
        const nx = px * c + qx * s, ny = py * c + qy * s, nz = pz * c + qz * s;
        this.vert(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, run / t[0], (j / sides) * wraps);
      }
    }
    const w = sides + 1;
    for (let i = 0; i + 1 < rows; i++) for (let j = 0; j < sides; j++) this.plate(front, start + i * w + j, start + (i + 1) * w + j, start + (i + 1) * w + j + 1, start + i * w + j + 1);
    this.thin = 0;
    return this;
  }

  // Turned shape about +y. profile: [radius, height] from bottom to top; a third
  // value of 1 marks a hard edge there.
  lathe(profile, sides = 12, turn = Math.PI * 2, from = 0) {
    if (!this.toProxy && this.grade.round < 1) {
      let wide = 0, low = 1e9, high = -1e9;
      for (const [r, y] of profile) { wide = Math.max(wide, r); low = Math.min(low, y); high = Math.max(high, y); }
      if (2 * wide * Math.max(high - low, wide) < this.grade.speck * 1.6) return this;
      sides = this.sides(sides, wide);
      if (this.plain) profile = thinned(profile.map(([r, y]) => [r, y]), this.grade.slack * Math.min(1, wide * 2));
    }
    const t = TILE[this.layer], last = profile.length - 1, whole = turn === Math.PI * 2 && from === 0, round = whole ? circle(sides) : arc(sides, turn, from), front = this.hand * turn < 0;
    // One ring of vertices at height y, radius r, whose normals lean by (out, up).
    const ring = (r, y, out, up, around, v) => {
      const first = this.count;
      for (let i = 0; i <= sides; i++) { const c = round[i * 2], s = round[i * 2 + 1]; this.vert(c * r, y, s * r, c * out, up, s * out, (i / sides) * around, v); }
      return first;
    };
    let run = 0, kept = -1, keptAround = 0;
    for (let k = 0; k < last; k++) {
      const [r0, y0, hard0] = profile[k], [r1, y1, hard1] = profile[k + 1], out = y1 - y0, up = r0 - r1, len = Math.sqrt(out * out + up * up);
      const around = Math.max(1, Math.round((turn * Math.max(r0, r1)) / t[0]));
      // A soft edge has one normal for both sides, so its ring serves twice.
      let a = kept;
      if (hard0 || a < 0 || around !== keptAround) {
        const p = profile[k ? k - 1 : 0];
        a = hard0 ? ring(r0, y0, out, up, around, run / t[1]) : ring(r0, y0, y1 - p[1], p[0] - r1, around, run / t[1]);
      }
      run += len;
      const s = profile[k + 2 > last ? last : k + 2], b = hard1 ? ring(r1, y1, out, up, around, run / t[1]) : ring(r1, y1, s[1] - y0, r0 - s[0], around, run / t[1]);
      for (let i = 0; i < sides; i++) {
        if (r0 > 1e-4) { if (front) this.emit(a + i, a + i + 1, b + i + 1); else this.emit(a + i, b + i + 1, a + i + 1); }
        if (r1 > 1e-4) { if (front) this.emit(a + i, b + i + 1, b + i); else this.emit(a + i, b + i, b + i + 1); }
      }
      kept = hard1 ? -1 : b; keptAround = around;
    }
    return this;
  }
  turned(x, y, z, profile, sides = 12) { return this.push().move(x, y, z).lathe(profile, sides).pop(); }
  ball(x, y, z, r, sides = 10, rings = 6, squash = 1) {
    const p = [];
    for (let i = 0; i <= rings; i++) { const a = (i / rings - 0.5) * Math.PI; p.push([Math.max(0, Math.cos(a)) * r, Math.sin(a) * r * squash]); }
    return this.push().move(x, y, z).lathe(p, sides).pop();
  }
  ring(x, y, z, R, r, sides = 14, tube = 6) {
    if (r < this.grade.bar || (this.plain && 4 * R * r < this.grade.speck)) return this;
    if (this.grade.round < 1) { sides = this.plain ? 9 : Math.max(8, Math.round(sides * 0.72)); tube = this.plain ? 3 : Math.min(tube, 5); }
    const p = [];
    for (let i = 0; i <= tube; i++) { const a = (i / tube) * Math.PI * 2; p.push([R + Math.cos(a) * r, Math.sin(a) * r]); }
    return this.push().move(x, y, z).lathe(p, sides).pop();
  }

  // Curved sheet: fn(u, v) gives [x, y, z] for u, v in 0..1. Smooth normals.
  // span: metres covered in u and v, for the texture. sky: optional fn(u, v).
  patch(nu, nv, fn, span = null, flip = false, sky = null) {
    const { cloth } = this.grade;
    if (cloth < 1) { const fewer = (n) => Math.max(Math.min(n, n > 11 ? (this.least ? 3 : 5) : n > 3 ? 2 : 1), Math.round(n * cloth)); nu = fewer(nu); nv = fewer(nv); }
    const t = TILE[this.layer], g = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) g.push(fn(i / nu, j / nv));
    const w = nu + 1, start = this.count, was = this.sky, s = flip ? -1 : 1;
    // A sheet that closes on itself has no edge there, so the light runs on across the seam.
    const p0 = g[(nv >> 1) * w], p1 = g[(nv >> 1) * w + nu], shut = nu > 2 && Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) < 1e-4;
    const [su, sv] = span ?? [t[0], t[1]];
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const l = g[j * w + (i ? i - 1 : shut ? nu - 1 : 0)], r = g[j * w + (i < nu ? i + 1 : shut ? 1 : nu)], d = g[Math.max(0, j - 1) * w + i], u = g[Math.min(nv, j + 1) * w + i];
        const ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], bx = u[0] - d[0], by = u[1] - d[1], bz = u[2] - d[2];
        const p = g[j * w + i];
        if (sky) this.open(sky(i / nu, j / nv));
        this.vert(p[0], p[1], p[2], (ay * bz - az * by) * s, (az * bx - ax * bz) * s, (ax * by - ay * bx) * s, ((i / nu) * su) / t[0], ((j / nv) * sv) / t[1]);
      }
    }
    this.sky = was;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = start + j * w + i; this.quad(a, a + 1, a + w + 1, a + w); }
    return this;
  }

  // Outline in (z, y), thickened along x.
  extrude(outline, half, bevel = 0, smooth = 0.7) {
    if (this.plain) bevel = 0;
    const n = outline.length, t = TILE[this.layer];
    let area = 0;
    for (let i = 0; i < n; i++) { const p = outline[i], q = outline[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
    if (area < 0) outline = outline.slice().reverse();
    const e = outline.map((p, i) => {
      const q = outline[(i + 1) % n], dz = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dz, dy) || 1;
      return [dy / l, -dz / l, l];
    });
    // Corner normals, shared where the outline bends gently.
    const corner = (i, side) => {
      const a = e[(i + n - 1) % n], b = e[i], dot = a[0] * b[0] + a[1] * b[1];
      if (dot > smooth) return [a[0] + b[0], a[1] + b[1]];
      return side ? b : a;
    };
    const inset = outline.map((p, i) => {
      const a = e[(i + n - 1) % n], b = e[i], k = 1 + a[0] * b[0] + a[1] * b[1];
      const m = Math.min(1 / Math.max(k, 0.25), 2);
      return [p[0] - (a[0] + b[0]) * bevel * m, p[1] - (a[1] + b[1]) * bevel * m];
    });
    let run = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, p = outline[i], q = outline[j], n0 = corner(i, 1), n1 = corner(j, 0);
      const h = half - bevel, a = this.vert(h, p[1], p[0], 0, n0[1], n0[0], h / t[0], run / t[1]);
      this.vert(h, q[1], q[0], 0, n1[1], n1[0], h / t[0], (run + e[i][2]) / t[1]);
      this.vert(-h, q[1], q[0], 0, n1[1], n1[0], -h / t[0], (run + e[i][2]) / t[1]);
      this.vert(-h, p[1], p[0], 0, n0[1], n0[0], -h / t[0], run / t[1]);
      this.quad(a, a + 1, a + 2, a + 3);
      if (bevel > 0) {
        for (const s of [1, -1]) {
          const P = inset[i], Q = inset[j], c = this.vert(s * half, P[1], P[0], s, 0, 0, P[0] / t[0], P[1] / t[1]);
          this.vert(s * half, Q[1], Q[0], s, 0, 0, Q[0] / t[0], Q[1] / t[1]);
          if (s > 0) this.quad(a, a + 1, c + 1, c); else this.quad(a + 3, a + 2, c + 1, c);
        }
      }
      run += e[i][2];
    }
    const faces = THREE.ShapeUtils.triangulateShape(inset.map((p) => new THREE.Vector2(p[0], p[1])), []);
    for (const s of [1, -1]) {
      const c = this.count;
      for (const p of inset) this.vert(s * half, p[1], p[0], s, 0, 0, p[0] / t[0], p[1] / t[1]);
      for (const f of faces) this.tri(c + f[0], c + f[1], c + f[2]);
    }
    return this;
  }

  // Flat panel with openings. outline and holes are lists of [s, t] along the unit axes S and
  // T from O, counter-clockwise from the front. With a thickness come the back, seen in the
  // light `inside`, and the sides of the openings; `edge` closes the rim of the panel too.
  sheet(O, S, T, outline, holes = [], thick = 0, { edge = false, inside = 1 } = {}) {
    const N = [S[1] * T[2] - S[2] * T[1], S[2] * T[0] - S[0] * T[2], S[0] * T[1] - S[1] * T[0]], t = TILE[this.layer], was = this.sky;
    const put = (p, d, a, b, c) => this.vert(O[0] + S[0] * p[0] + T[0] * p[1] - N[0] * d, O[1] + S[1] * p[0] + T[1] * p[1] - N[1] * d, O[2] + S[2] * p[0] + T[2] * p[1] - N[2] * d,
      S[0] * a + T[0] * b + N[0] * c, S[1] * a + T[1] * b + N[1] * c, S[2] * a + T[2] * b + N[2] * c, p[0] / t[0], (p[1] + d) / t[1]);
    const flat = (ring) => ring.map((p) => new THREE.Vector2(p[0], p[1])), all = [outline, ...holes].flat();
    const faces = THREE.ShapeUtils.triangulateShape(flat(outline), holes.map(flat));
    for (const d of thick ? [0, thick] : [0]) {
      if (d) this.open(inside);
      const first = this.count;
      for (const p of all) put(p, d, 0, 0, d ? -1 : 1);
      for (const f of faces) this.tri(first + f[0], first + f[1], first + f[2]);
    }
    this.sky = was;
    if (thick) for (const ring of edge ? [outline, ...holes] : holes) {
      const out = ring === outline ? 1 : -1;
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length], a = (q[1] - p[1]) * out, b = (p[0] - q[0]) * out, first = put(p, 0, a, b, 0);
        put(q, 0, a, b, 0); put(q, thick, a, b, 0); put(p, thick, a, b, 0);
        this.quad(first, first + 1, first + 2, first + 3);
      });
    }
    return this;
  }

  // Picture from the sign atlas: centre, half width, half height, facing local +z.
  sign(rect, x, y, z, hw, hh) {
    if (this.boards) {
      const b = this.boards, was = b.m;
      b.m = this.m; b.use(LAYER.SIGN, '#ffffff', 0).face([x - hw, y - hh, z + 0.01], [x + hw, y - hh, z + 0.01], [x + hw, y + hh, z + 0.01], [x - hw, y + hh, z + 0.01], rect);
      b.m = was;
      return this;
    }
    const { layer, rgb, worn } = this;
    this.layer = LAYER.SIGN; this.rgb = [255, 255, 255]; this.worn = Math.min(worn, 60);
    this.face([x - hw, y - hh, z], [x + hw, y - hh, z], [x + hw, y + hh, z], [x - hw, y + hh, z], [rect[0], rect[1], rect[2], rect[3]]);
    this.layer = layer; this.rgb = rgb; this.worn = worn;
    return this;
  }

  // Takes over everything another kit holds.
  join(other) {
    const n = this.count, m = other.count;
    for (const [name, per] of [['P', 3], ['N', 3], ['U', 2], ['T', 1], ['F', 1]]) {
      if ((n + m) * per > this[name].length) this[name] = grow(this[name], (n + m) * per);
      this[name].set(other[name].subarray(0, m * per), n * per);
    }
    for (const [name, used] of [['I', 'used'], ['J', 'casting']]) {
      const from = this[used], more = other[used];
      if (from + more > this[name].length) this[name] = grow(this[name], from + more);
      for (let i = 0; i < more; i++) this[name][from + i] = other[name][i] + n;
      this[used] += more;
    }
    this.count += m;
    return this;
  }

  // The box round all of it, or `other` where there is nothing.
  bounds(other = null) {
    if (!this.count) return other;
    const { P } = this, low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9];
    for (let i = 0, n = this.count * 3; i < n; i += 3) for (let c = 0; c < 3; c++) { const v = P[i + c]; if (v < low[c]) low[c] = v; if (v > high[c]) high[c] = v; }
    return new THREE.Box3(new THREE.Vector3(...low), new THREE.Vector3(...high));
  }

  get empty() { return this.used === 0 && this.casting === 0; }
  get triangles() { return this.used / 3; }

  // For the shared cheap material: colour with the grime worked in, and the light that
  // reaches each corner (sun, sky, palette slot or nothing, glow).
  geometry(cheap = false) {
    // Copies, unless the memory was measured out to fit.
    const g = new THREE.BufferGeometry(), n = this.count, whole = n === this.T.length, own = (a, per) => (whole ? a : a.slice(0, n * per));
    g.setAttribute('position', new THREE.BufferAttribute(own(this.P, 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(own(this.N, 3), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(own(this.U, 2), 2));
    const T = new Uint8Array(own(this.T, 1).buffer), F = new Uint8Array(own(this.F, 1).buffer);
    if (cheap) {
      for (let i = 0; i < n * 4; i += 4) {
        const slot = F[i + 3] & 15, y = this.P[(i >> 2) * 3 + 1];
        let k = 1 - 0.13 * (F[i + 1] / 255);
        if (cheap !== 'fleet' && slot && y < 1.1) k *= 1 - 0.034 * slot * Math.min(1, 1.1 - y);
        T[i] *= k; T[i + 1] *= k; T[i + 2] *= k;
        F[i + 1] = F[i]; F[i] = 255; F[i + 3] = F[i + 2]; F[i + 2] = cheap === 'fleet' ? slot * 17 : 0;
      }
    }
    g.setAttribute(cheap ? 'ink' : 'tint', new THREE.BufferAttribute(T, 4));
    g.setAttribute(cheap ? 'light' : 'fx', new THREE.BufferAttribute(F, 4, true));
    const index = n > 65535 ? new Uint32Array(this.used + this.casting) : new Uint16Array(this.used + this.casting);
    index.set(this.I.subarray(0, this.used));
    index.set(this.J.subarray(0, this.casting), this.used);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    // The sphere round the bounding box will do.
    g.boundingBox = this.known ?? this.bounds(new THREE.Box3(new THREE.Vector3(), new THREE.Vector3()));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    g.setDrawRange(0, this.used);
    g.userData.casters = { start: this.used, count: this.casting };
    return g;
  }

  // Static mesh. When proxies were given, the shadow passes draw only those.
  mesh(name, material, { shadow = true, cheap = false } = {}) {
    const geometry = this.geometry(cheap), mesh = new THREE.Mesh(geometry, material);
    const { start, count } = geometry.userData.casters, shown = this.used;
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.castShadow = shadow && count > 0;
    if (mesh.castShadow) {
      mesh.onBeforeShadow = () => geometry.setDrawRange(start, count);
      mesh.onAfterShadow = () => geometry.setDrawRange(0, shown);
    }
    return mesh;
  }
}
