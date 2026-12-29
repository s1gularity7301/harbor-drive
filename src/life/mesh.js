// Small mesh builder for everything alive or on wheels. Surfaces come from charts:
// a grid of rays shot from inside an implicit field to its surface, with normals
// and occlusion from the field itself. Outlines (hems, windows, lamps) are cut
// exactly by splitting triangles along the zero line of a function.
import * as THREE from 'three';
import { trace } from './sdf.js';

const EPS = 0.0015;

export class Geo {
  constructor() {
    this.p = []; this.n = []; this.t = []; this.ao = []; this.sk = [];
    this.tri = []; this.reg = [];
    this.skins = [null];
    this.skinId = 0;
  }

  get count() { return this.ao.length; }
  get faces() { return this.reg.length; }

  // Skinning rule for the vertices that follow: fn(x, y, z, out) fills [bone, weight, ...].
  skin(fn) {
    let id = this.skins.indexOf(fn);
    if (id < 0) id = this.skins.push(fn) - 1;
    this.skinId = id;
    return this;
  }

  vertex(x, y, z, nx, ny, nz, u = 0, v = 0, ao = 1) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.t.push(u, v);
    this.ao.push(ao);
    this.sk.push(this.skinId);
    return this.ao.length - 1;
  }

  // Turns itself to agree with the vertex normals; slivers are dropped.
  triangle(a, b, c, region) {
    const { p, n } = this;
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
    const ux = p[b * 3] - ax, uy = p[b * 3 + 1] - ay, uz = p[b * 3 + 2] - az;
    const vx = p[c * 3] - ax, vy = p[c * 3 + 1] - ay, vz = p[c * 3 + 2] - az;
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    if (gx * gx + gy * gy + gz * gz < 1e-15) return;
    const d = gx * (n[a * 3] + n[b * 3] + n[c * 3]) + gy * (n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1])
      + gz * (n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2]);
    if (d >= 0) this.tri.push(a, b, c); else this.tri.push(a, c, b);
    this.reg.push(region);
  }

  quad(a, b, c, d, region) {
    this.triangle(a, b, c, region);
    this.triangle(a, c, d, region);
  }

  link(first, nu, nv, region, closed) {
    const w = closed ? nu : nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = first + j * w + i, b = first + j * w + ((i + 1) % w);
        const r = typeof region === 'function' ? region(i, j) : region;
        // Alternate the diagonal so round shapes stay even.
        if ((i + j) & 1) this.quad(a, b, b + w, a + w, r); else this.quad(b, b + w, a + w, a, r);
      }
    }
  }

  // ray(u, v, r) fills r = {ox, oy, oz, dx, dy, dz, far}. bump(x, y, z) lifts the
  // surface along its normal and shapes the normal with it.
  chart(f, { nu, nv, ray, region, closed = false, uv, bump, ao = 0.05, inset = 0, least }) {
    const r = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1, far: 1 };
    const g = bump ? (x, y, z) => f(x, y, z) - bump(x, y, z) : f;
    const first = this.count, w = closed ? nu : nu + 1;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i < w; i++) {
        const u = i / nu, v = j / nv;
        ray(u, v, r);
        const l = 1 / Math.hypot(r.dx, r.dy, r.dz), dx = r.dx * l, dy = r.dy * l, dz = r.dz * l;
        const d = trace(f, r.ox, r.oy, r.oz, dx, dy, dz, r.far, least);
        let x = r.ox + dx * d, y = r.oy + dy * d, z = r.oz + dz * d;
        if (bump) { const h = bump(x, y, z); x += dx * h; y += dy * h; z += dz * h; }
        const e = EPS, m = g(x, y, z);
        let nx = g(x + e, y, z) - m, ny = g(x, y + e, z) - m, nz = g(x, y, z + e) - m;
        const q = Math.hypot(nx, ny, nz);
        if (q > 1e-9) { nx /= q; ny /= q; nz /= q; } else { nx = dx; ny = dy; nz = dz; }
        let shade = 1;
        if (ao > 0) {
          const a = f(x + nx * ao, y + ny * ao, z + nz * ao) / ao, b = f(x + nx * ao * 3, y + ny * ao * 3, z + nz * ao * 3) / (ao * 3);
          shade = Math.max(0.25, Math.min(1, 0.12 + 0.5 * Math.max(0, a) + 0.45 * Math.max(0, b)));
        }
        if (inset) { x -= nx * inset; y -= ny * inset; z -= nz * inset; }
        const at = uv ? uv(x, y, z, u, v) : null;
        this.vertex(x, y, z, nx, ny, nz, at ? at[0] : u, at ? at[1] : v, shade);
      }
    }
    this.link(first, nu, nv, region, closed);
    return this;
  }

  // Free surface: at(u, v) returns [x, y, z]. Normals follow the grid; `out` is a
  // point (or a function of the vertex) they should point away from.
  grid(at, { nu, nv, region, closed = false, uv, out, ao }) {
    const w = closed ? nu : nu + 1, pts = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i < w; i++) pts.push(at(i / nu, j / nv));
    const get = (i, j) => pts[Math.max(0, Math.min(nv, j)) * w + (closed ? (i + w) % w : Math.max(0, Math.min(nu, i)))];
    const first = this.count;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i < w; i++) {
        const q = get(i, j), a = get(i - 1, j), b = get(i + 1, j), c = get(i, j - 1), d = get(i, j + 1);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        if (out) {
          const o = typeof out === 'function' ? out(q) : out;
          if ((q[0] - o[0]) * nx + (q[1] - o[1]) * ny + (q[2] - o[2]) * nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        }
        const t = uv ? uv(i / nu, j / nv, q) : [i / nu, j / nv];
        this.vertex(q[0], q[1], q[2], nx, ny, nz, t[0], t[1], ao ? ao(i / nu, j / nv, q) : 1);
      }
    }
    this.link(first, nu, nv, region, closed);
    return this;
  }

  // Round bar along a path of [x, y, z] with one radius or one per point.
  tube(path, radius, segs, region, { caps = true, squash = 1, ao = 1 } = {}) {
    const n = path.length, first = this.count;
    let ux = 0, uy = 0, uz = 0;
    for (let i = 0; i < n; i++) {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], c = path[i];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const l = Math.hypot(tx, ty, tz) || 1;
      tx /= l; ty /= l; tz /= l;
      if (i === 0) {
        if (Math.abs(ty) < 0.8) { ux = 0; uy = 1; uz = 0; } else { ux = 1; uy = 0; uz = 0; }
      }
      const d = ux * tx + uy * ty + uz * tz;
      ux -= d * tx; uy -= d * ty; uz -= d * tz;
      const q = Math.hypot(ux, uy, uz) || 1;
      ux /= q; uy /= q; uz /= q;
      const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
      const r = Array.isArray(radius) ? radius[i] : radius;
      for (let k = 0; k < segs; k++) {
        const s = (k / segs) * Math.PI * 2, cs = Math.cos(s), sn = Math.sin(s) * squash;
        const nx = ux * cs + wx * sn, ny = uy * cs + wy * sn, nz = uz * cs + wz * sn, m = 1 / (Math.hypot(nx, ny, nz) || 1);
        this.vertex(c[0] + nx * r, c[1] + ny * r, c[2] + nz * r, nx * m, ny * m, nz * m, k / segs, i / (n - 1), ao);
      }
    }
    this.link(first, segs, n - 1, region, true);
    if (caps) {
      for (const [ring, dir] of [[0, -1], [n - 1, 1]]) {
        const c = path[ring], e = path[ring === 0 ? 1 : n - 2];
        const l = Math.hypot(c[0] - e[0], c[1] - e[1], c[2] - e[2]) || 1;
        const nx = (c[0] - e[0]) / l, ny = (c[1] - e[1]) / l, nz = (c[2] - e[2]) / l;
        const start = this.count;
        for (let k = 0; k < segs; k++) {
          const o = (first + ring * segs + k) * 3;
          this.vertex(this.p[o], this.p[o + 1], this.p[o + 2], nx, ny, nz, 0, 0, ao);
        }
        for (let k = 1; k + 1 < segs; k++) this.triangle(start, start + k, start + k + 1, region);
      }
    }
    return this;
  }

  // Turned part: profile of [radius, along] about an axis through `at`. Corners
  // sharper than about 35 degrees stay sharp. region may be a function of the segment.
  lathe(profile, segs, region, { axis = 'x', at = [0, 0, 0], ao = 1 } = {}) {
    const n = profile.length, seg = [];
    for (let i = 0; i + 1 < n; i++) {
      const dr = profile[i + 1][0] - profile[i][0], da = profile[i + 1][1] - profile[i][1], l = Math.hypot(dr, da) || 1;
      seg.push([da / l, -dr / l]);
    }
    const mix = (a, b) => {
      if (!b || a[0] * b[0] + a[1] * b[1] < 0.82) return a;
      const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y);
      return [x / l, y / l];
    };
    const put = (r, a, nr, na, k) => {
      const s = (k / segs) * Math.PI * 2, c = Math.cos(s), q = Math.sin(s);
      const u = k / segs, v = a;
      if (axis === 'x') return this.vertex(at[0] + a, at[1] + r * c, at[2] + r * q, na, nr * c, nr * q, u, v, ao);
      if (axis === 'y') return this.vertex(at[0] + r * q, at[1] + a, at[2] + r * c, nr * q, na, nr * c, u, v, ao);
      return this.vertex(at[0] + r * c, at[1] + r * q, at[2] + a, nr * c, nr * q, na, u, v, ao);
    };
    for (let i = 0; i + 1 < n; i++) {
      const n0 = mix(seg[i], seg[i - 1]), n1 = mix(seg[i], seg[i + 1]);
      const first = this.count;
      for (let k = 0; k <= segs; k++) put(profile[i][0], profile[i][1], n0[0], n0[1], k);
      for (let k = 0; k <= segs; k++) put(profile[i + 1][0], profile[i + 1][1], n1[0], n1[1], k);
      const r = typeof region === 'function' ? region(i) : region;
      for (let k = 0; k < segs; k++) this.quad(first + k, first + k + 1, first + segs + 1 + k + 1, first + segs + 1 + k, r);
    }
    return this;
  }

  // Box with optional chamfer; frame turns it: [xAxis, yAxis, zAxis].
  box(c, h, region, { frame, ao = 1, bevel = 0 } = {}) {
    const F = frame ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const put = (a, n) => {
      const x = c[0] + F[0][0] * a[0] + F[1][0] * a[1] + F[2][0] * a[2];
      const y = c[1] + F[0][1] * a[0] + F[1][1] * a[1] + F[2][1] * a[2];
      const z = c[2] + F[0][2] * a[0] + F[1][2] * a[1] + F[2][2] * a[2];
      return this.vertex(x, y, z, F[0][0] * n[0] + F[1][0] * n[1] + F[2][0] * n[2],
        F[0][1] * n[0] + F[1][1] * n[1] + F[2][1] * n[2], F[0][2] * n[0] + F[1][2] * n[1] + F[2][2] * n[2], 0, 0, ao);
    };
    const corners = {};
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      for (const s of [-1, 1]) {
        const ids = [];
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const q = [0, 0, 0], n = [0, 0, 0];
          q[axis] = s * h[axis]; q[u] = a * (h[u] - bevel); q[v] = b * (h[v] - bevel);
          n[axis] = s;
          if (bevel) { n[u] = a * 0.35; n[v] = b * 0.35; const l = Math.hypot(...n); n[0] /= l; n[1] /= l; n[2] /= l; }
          const id = put(q, n);
          ids.push(id);
          const key = [0, 0, 0]; key[axis] = s; key[u] = a; key[v] = b;
          (corners[key.join()] ??= {})[axis] = id;
        }
        this.quad(...ids, region);
      }
    }
    if (bevel) {
      for (let axis = 0; axis < 3; axis++) {
        const u = (axis + 1) % 3, v = (axis + 2) % 3;
        for (const a of [-1, 1]) for (const b of [-1, 1]) {
          const k0 = [0, 0, 0], k1 = [0, 0, 0];
          k0[axis] = -1; k1[axis] = 1; k0[u] = k1[u] = a; k0[v] = k1[v] = b;
          const p = corners[k0.join()], q = corners[k1.join()];
          this.quad(p[u], p[v], q[v], q[u], region);
        }
      }
      for (const k of Object.values(corners)) this.triangle(k[0], k[1], k[2], region);
    }
    return this;
  }

  // Flat outline of [x, y, z] points, fan-filled, one normal.
  fan(points, normal, region, { uv, ao = 1 } = {}) {
    const first = this.count;
    points.forEach((q, i) => this.vertex(q[0], q[1], q[2], normal[0], normal[1], normal[2], uv ? uv[i][0] : 0, uv ? uv[i][1] : 0, ao));
    for (let i = 1; i + 1 < points.length; i++) this.triangle(first, first + i, first + i + 1, region);
    return this;
  }

  // Cuts the faces from `from` on along s(x, y, z, nx, ny, nz) = 0. inside (s > 0)
  // and outside are a region, a function of the old region, null to remove, or
  // undefined to leave alone.
  split(from, s, inside, outside, only) {
    const { p, n, t, ao, sk } = this;
    const value = new Map(), cut = new Map();
    const at = (i) => {
      let v = value.get(i);
      if (v === undefined) {
        v = s(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
        if (Math.abs(v) < 1e-7) v = 1e-7;
        value.set(i, v);
      }
      return v;
    };
    const tri = this.tri.slice(from * 3), reg = this.reg.slice(from);
    this.tri.length = from * 3;
    this.reg.length = from;
    const pick = (rule, r) => (rule === undefined ? r : typeof rule === 'function' ? rule(r) : rule);
    const add = (a, b, c, rule, r) => {
      const q = pick(rule, r);
      if (q === null) return;
      this.tri.push(a, b, c);
      this.reg.push(q);
    };
    const between = (a, b) => {
      const key = a < b ? a * 1048576 + b : b * 1048576 + a;
      let i = cut.get(key);
      if (i !== undefined) return i;
      const va = at(a), vb = at(b), k = va / (va - vb);
      const m = (list, w, c) => list[a * w + c] + (list[b * w + c] - list[a * w + c]) * k;
      const nx = m(n, 3, 0), ny = m(n, 3, 1), nz = m(n, 3, 2), l = Math.hypot(nx, ny, nz) || 1;
      const keep = this.skinId;
      this.skinId = sk[a];
      i = this.vertex(m(p, 3, 0), m(p, 3, 1), m(p, 3, 2), nx / l, ny / l, nz / l, m(t, 2, 0), m(t, 2, 1), m(ao, 1, 0));
      this.skinId = keep;
      cut.set(key, i);
      return i;
    };
    for (let q = 0; q < reg.length; q++) {
      const r = reg[q], a = tri[q * 3], b = tri[q * 3 + 1], c = tri[q * 3 + 2];
      if (only !== undefined && (Array.isArray(only) ? !only.includes(r) : r !== only)) { this.tri.push(a, b, c); this.reg.push(r); continue; }
      const ia = at(a) > 0, ib = at(b) > 0, ic = at(c) > 0, k = ia + ib + ic;
      if (k === 3) { add(a, b, c, inside, r); continue; }
      if (k === 0) { add(a, b, c, outside, r); continue; }
      // Rotate so that the odd one out comes first.
      let x = a, y = b, z = c;
      const odd = k === 1;
      if (ib === odd && ia !== odd && ic !== odd) { x = b; y = c; z = a; } else if (ic === odd && ia !== odd && ib !== odd) { x = c; y = a; z = b; }
      const m = between(x, y), w = between(x, z);
      const lone = odd ? inside : outside, pair = odd ? outside : inside;
      add(x, m, w, lone, r);
      add(m, y, z, pair, r);
      add(m, z, w, pair, r);
    }
    return this;
  }

  // Drops faces from `from` on whose own normal has less than `least` along an axis.
  prune(from, axis, sign, least) {
    const { p } = this, tri = this.tri.slice(0, from * 3), reg = this.reg.slice(0, from), u = [0, 0, 0], v = [0, 0, 0];
    for (let q = from; q < this.reg.length; q++) {
      const a = this.tri[q * 3] * 3, b = this.tri[q * 3 + 1] * 3, c = this.tri[q * 3 + 2] * 3;
      for (let i = 0; i < 3; i++) { u[i] = p[b + i] - p[a + i]; v[i] = p[c + i] - p[a + i]; }
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (n[axis] * sign < least * Math.hypot(...n)) continue;
      tri.push(a / 3, b / 3, c / 3);
      reg.push(this.reg[q]);
    }
    this.tri = tri;
    this.reg = reg;
    return this;
  }

  // Halves the edges longer than `size` that lie near the zero line of s, so that a
  // small outline can be cut from a coarse surface.
  refine(from, s, size, only, rounds = 3) {
    const { p, n, t, ao, sk } = this;
    for (let round = 0; round < rounds; round++) {
      const value = new Map(), cut = new Map(), tri = this.tri.slice(0, from * 3), reg = this.reg.slice(0, from);
      const at = (i) => {
        let v = value.get(i);
        if (v === undefined) value.set(i, v = Math.abs(s(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], n[i * 3], n[i * 3 + 1], n[i * 3 + 2])));
        return v;
      };
      const half = (a, b) => {
        const key = a < b ? a * 1048576 + b : b * 1048576 + a;
        let i = cut.get(key);
        if (i !== undefined) return i;
        const l = Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
        if (l < size || Math.min(at(a), at(b)) > l * 0.45) i = -1;
        else {
          const m = (list, w, c) => (list[a * w + c] + list[b * w + c]) / 2, nx = m(n, 3, 0), ny = m(n, 3, 1), nz = m(n, 3, 2), q = Math.hypot(nx, ny, nz) || 1, keep = this.skinId;
          this.skinId = sk[a];
          i = this.vertex(m(p, 3, 0), m(p, 3, 1), m(p, 3, 2), nx / q, ny / q, nz / q, m(t, 2, 0), m(t, 2, 1), m(ao, 1, 0));
          this.skinId = keep;
        }
        cut.set(key, i);
        return i;
      };
      let changed = false;
      for (let q = from; q < this.reg.length; q++) {
        const r = this.reg[q];
        let a = this.tri[q * 3], b = this.tri[q * 3 + 1], c = this.tri[q * 3 + 2];
        const add = (x, y, z) => { tri.push(x, y, z); reg.push(r); };
        if (only !== undefined && r !== only) { add(a, b, c); continue; }
        let x = half(a, b), y = half(b, c), z = half(c, a);
        const k = (x >= 0) + (y >= 0) + (z >= 0);
        if (!k) { add(a, b, c); continue; }
        changed = true;
        if (k === 3) { add(a, x, z); add(x, b, y); add(z, y, c); add(x, y, z); continue; }
        // Turn so that the first edge is cut and, with two, the last one is not.
        while (x < 0 || (k === 2 && z >= 0)) [a, b, c, x, y, z] = [b, c, a, y, z, x];
        if (k === 1) { add(a, x, c); add(x, b, c); } else { add(x, b, y); add(a, x, y); add(a, y, c); }
      }
      this.tri = tri;
      this.reg = reg;
      if (!changed) break;
    }
    return this;
  }

  // Recolours the strip |d| < w. Two cuts, so it may be thinner than the mesh.
  band(from, d, w, region, only) {
    const list = Array.isArray(only) ? only : [only];
    this.split(from, (...a) => d(...a) + w, (r) => r + 100, undefined, list);
    return this.split(from, (...a) => w - d(...a), region, (r) => r - 100, list.map((r) => r + 100));
  }

  // Moves the faces of one region into another mesh, pushed along their normals.
  extract(region, shift = 0, into = new Geo(), as = region, from = 0) {
    const map = new Map(), tri = [], reg = [];
    into.skins = this.skins;
    for (let q = 0; q < this.reg.length; q++) {
      const ids = this.tri.slice(q * 3, q * 3 + 3);
      if (this.reg[q] !== region || q < from) { tri.push(...ids); reg.push(this.reg[q]); continue; }
      for (const i of ids) {
        if (!map.has(i)) {
          const { p, n, t } = this;
          into.skinId = this.sk[i];
          map.set(i, into.vertex(p[i * 3] + n[i * 3] * shift, p[i * 3 + 1] + n[i * 3 + 1] * shift, p[i * 3 + 2] + n[i * 3 + 2] * shift,
            n[i * 3], n[i * 3 + 1], n[i * 3 + 2], t[i * 2], t[i * 2 + 1], this.ao[i]));
        }
        into.tri.push(map.get(i));
      }
      into.reg.push(as);
    }
    this.tri = tri;
    this.reg = reg;
    return into;
  }

  // Applies m (THREE.Matrix4) to the vertices from index `from`.
  transform(m, from = 0) {
    const e = m.elements, { p, n } = this;
    const flip = m.determinant() < 0;
    for (let i = from; i < this.count; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      p[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      p[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      p[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = n[i * 3], b = n[i * 3 + 1], c = n[i * 3 + 2];
      const q = [e[0] * a + e[4] * b + e[8] * c, e[1] * a + e[5] * b + e[9] * c, e[2] * a + e[6] * b + e[10] * c];
      const l = Math.hypot(...q) || 1;
      n[i * 3] = q[0] / l; n[i * 3 + 1] = q[1] / l; n[i * 3 + 2] = q[2] / l;
    }
    if (flip) {
      for (let q = 0; q < this.reg.length; q++) {
        if (this.tri[q * 3] < from) continue;
        const b = this.tri[q * 3 + 1];
        this.tri[q * 3 + 1] = this.tri[q * 3 + 2];
        this.tri[q * 3 + 2] = b;
      }
    }
    return this;
  }

  // Copies everything from `vertexFrom`/`faceFrom` on, mirrored across x = 0.
  mirror(vertexFrom, faceFrom, { region = (r) => r, skin = null } = {}) {
    const count = this.count, faces = this.faces, offset = count - vertexFrom, keep = this.skinId;
    for (let i = vertexFrom; i < count; i++) {
      this.skinId = this.sk[i];
      if (skin) this.skin(skin(this.skins[this.sk[i]]));
      this.vertex(-this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2], -this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2],
        this.t[i * 2], this.t[i * 2 + 1], this.ao[i]);
    }
    for (let q = faceFrom; q < faces; q++) {
      this.tri.push(this.tri[q * 3] + offset, this.tri[q * 3 + 2] + offset, this.tri[q * 3 + 1] + offset);
      this.reg.push(region(this.reg[q]));
    }
    this.skinId = keep;
    return this;
  }

  append(other, m) {
    const base = this.count, from = this.count;
    const map = other.skins.map((fn) => { this.skin(fn); return this.skinId; });
    for (const v of other.p) this.p.push(v);
    for (const v of other.n) this.n.push(v);
    for (const v of other.t) this.t.push(v);
    for (const v of other.ao) this.ao.push(v);
    for (const v of other.sk) this.sk.push(map[v]);
    for (const i of other.tri) this.tri.push(i + base);
    for (const r of other.reg) this.reg.push(r);
    if (m) this.transform(m, from);
    return this;
  }

  // One BufferGeometry; vertices are shared within a region only.
  build({ radius } = {}) {
    const map = new Map(), order = [], regions = [], index = [];
    for (let q = 0; q < this.reg.length; q++) {
      const r = this.reg[q];
      for (let k = 0; k < 3; k++) {
        const i = this.tri[q * 3 + k], key = i * 64 + r;
        let id = map.get(key);
        if (id === undefined) {
          id = order.push(i) - 1;
          regions.push(r);
          map.set(key, id);
        }
        index.push(id);
      }
    }
    const n = order.length;
    const pos = new Float32Array(n * 3), nor = new Int16Array(n * 4), uv = new Float32Array(n * 2), mat = new Uint8Array(n * 4);
    const bone = new Uint8Array(n * 4), weight = new Uint8Array(n * 4), out = [0, 1, 0, 0, 0, 0, 0, 0];
    for (let j = 0; j < n; j++) {
      const i = order[j];
      for (let c = 0; c < 3; c++) {
        pos[j * 3 + c] = this.p[i * 3 + c];
        nor[j * 4 + c] = Math.round(Math.max(-1, Math.min(1, this.n[i * 3 + c])) * 32767);
      }
      uv[j * 2] = this.t[i * 2];
      uv[j * 2 + 1] = this.t[i * 2 + 1];
      mat[j * 4] = regions[j];
      mat[j * 4 + 1] = Math.round(Math.max(0, Math.min(1, this.ao[i])) * 255);
      const fn = this.skins[this.sk[i]];
      if (fn) {
        out.fill(0);
        fn(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2], out);
        const sum = out[1] + out[3] + out[5] + out[7] || 1;
        let left = 255;
        for (let k = 0; k < 4; k++) {
          bone[j * 4 + k] = out[k * 2];
          const w = Math.min(left, Math.round((out[k * 2 + 1] / sum) * 255));
          weight[j * 4 + k] = w;
          left -= w;
        }
        weight[j * 4] += left;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('mat', new THREE.BufferAttribute(mat, 4));
    if (this.skins.length > 1) {
      g.setAttribute('bone', new THREE.BufferAttribute(bone, 4));
      g.setAttribute('weight', new THREE.BufferAttribute(weight, 4, true));
    }
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
    g.computeBoundingSphere();
    if (radius) g.boundingSphere.radius = Math.max(g.boundingSphere.radius, radius);
    return g;
  }
}
