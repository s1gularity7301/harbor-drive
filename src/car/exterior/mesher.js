// Mesh building: growable parts merged per material, trimmed panels cut out of a
// parametric surface by signed fields, and the hard-surface primitives.
import * as THREE from 'three';
import { clamp } from '../../core/math.js';

// ---------------------------------------------------------------- parts
export class Part {
  constructor() {
    this.p = []; this.n = []; this.t = []; this.a = []; this.i = [];
  }
  get count() { return this.a.length; }
  vert(x, y, z, nx, ny, nz, u = 0, v = 0, ao = 1) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.t.push(u, v);
    this.a.push(ao);
    return this.a.length - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // Appends another part, optionally reflected across the centreline.
  add(o, mirror = false) {
    const base = this.count, s = mirror ? -1 : 1;
    for (let k = 0; k < o.p.length; k += 3) {
      this.p.push(o.p[k] * s, o.p[k + 1], o.p[k + 2]);
      this.n.push(o.n[k] * s, o.n[k + 1], o.n[k + 2]);
    }
    for (const t of o.t) this.t.push(t);
    for (const a of o.a) this.a.push(a);
    for (let k = 0; k < o.i.length; k += 3) {
      if (mirror) this.i.push(o.i[k] + base, o.i[k + 2] + base, o.i[k + 1] + base);
      else this.i.push(o.i[k] + base, o.i[k + 1] + base, o.i[k + 2] + base);
    }
    return this;
  }
  both(o) { return this.add(o).add(o, true); }
  // Appends a three.js geometry under a matrix.
  geo(g, m, ao = 1) {
    if (m) g.applyMatrix4(m);
    const { position, normal, uv } = g.attributes, base = this.count;
    for (let k = 0; k < position.count; k++) {
      this.vert(position.getX(k), position.getY(k), position.getZ(k),
        normal.getX(k), normal.getY(k), normal.getZ(k), uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0, ao);
    }
    if (g.index) for (const k of g.index.array) this.i.push(k + base);
    else for (let k = 0; k < position.count; k++) this.i.push(k + base);
    g.dispose();
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('ao', new THREE.Float32BufferAttribute(this.a, 1));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    return g;
  }
}

// Parts by the name of their surface, made when they are first asked for.
export const bag = () => new Proxy({}, { get: (o, k) => (o[k] ??= new Part()) });

// ---------------------------------------------------------------- 2D signed distance
// Closed outline with filleted corners: [[a, b, radius?], ...]; + inside.
export function outline(corners, defaultRadius = 0.02) {
  const pts = [];
  const n = corners.length;
  for (let k = 0; k < n; k++) {
    const p = corners[k], a = corners[(k + n - 1) % n], b = corners[(k + 1) % n];
    const r = p[2] ?? defaultRadius;
    let ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    ax /= la; ay /= la; bx /= lb; by /= lb;
    const half = Math.acos(clamp(ax * bx + ay * by, -1, 1)) / 2;
    if (r < 1e-4 || half > 1.5) { pts.push([p[0], p[1]]); continue; }
    const cut = Math.min(r / Math.tan(half), la * 0.49, lb * 0.49), rr = cut * Math.tan(half);
    const hx = ax + bx, hy = ay + by, hl = Math.hypot(hx, hy), dist = rr / Math.sin(half);
    const cx = p[0] + (hx / hl) * dist, cy = p[1] + (hy / hl) * dist;
    const s0 = Math.atan2(p[1] + ay * cut - cy, p[0] + ax * cut - cx);
    let ds = Math.atan2(p[1] + by * cut - cy, p[0] + bx * cut - cx) - s0;
    ds -= Math.PI * 2 * Math.round(ds / (Math.PI * 2));
    const steps = Math.max(2, Math.ceil(Math.abs(ds) / 0.2));
    for (let s = 0; s <= steps; s++) pts.push([cx + rr * Math.cos(s0 + (ds * s) / steps), cy + rr * Math.sin(s0 + (ds * s) / steps)]);
  }
  return polygon(pts);
}

export function polygon(pts) {
  const n = pts.length, X = new Float64Array(n + 1), Y = new Float64Array(n + 1);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let k = 0; k <= n; k++) {
    const p = pts[k % n];
    X[k] = p[0]; Y[k] = p[1];
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
  }
  const f = (x, y) => {
    const ox = Math.max(x0 - x, x - x1, 0), oy = Math.max(y0 - y, y - y1, 0);
    const far = Math.hypot(ox, oy);
    if (far > 0.12) return -far;
    let d = 1e9, inside = false;
    for (let k = 0; k < n; k++) {
      const ax = X[k], ay = Y[k], ex = X[k + 1] - ax, ey = Y[k + 1] - ay, px = x - ax, py = y - ay;
      const t = clamp((px * ex + py * ey) / (ex * ex + ey * ey || 1), 0, 1);
      const qx = px - ex * t, qy = py - ey * t, q = qx * qx + qy * qy;
      if (q < d) d = q;
      if (ay > y !== Y[k + 1] > y && x < (ex * (y - ay)) / ey + ax) inside = !inside;
    }
    return inside ? Math.sqrt(d) : -Math.sqrt(d);
  };
  f.points = pts;
  return f;
}

// Open polyline as a field: + on the left of travel. The ends run on straight.
export function polyline(pts) {
  const n = pts.length;
  return (x, y) => {
    let d = 1e9, side = 1;
    for (let k = 0; k < n - 1; k++) {
      const ax = pts[k][0], ay = pts[k][1], ex = pts[k + 1][0] - ax, ey = pts[k + 1][1] - ay;
      const l2 = ex * ex + ey * ey || 1;
      const t = clamp(((x - ax) * ex + (y - ay) * ey) / l2, k === 0 ? -50 : 0, k === n - 2 ? 50 : 1);
      const qx = x - ax - ex * t, qy = y - ay - ey * t, q = qx * qx + qy * qy;
      if (q < d) {
        d = q;
        side = ex * qy - ey * qx >= 0 ? 1 : -1;
      }
    }
    return side * Math.sqrt(d);
  };
}

// ---------------------------------------------------------------- trimmed panels
// surface(u, v, out) with outward normal along dP/du x dP/dv.
export class Sheet {
  constructor(surface, us, vs, uvOf) {
    this.surface = surface;
    this.us = us;
    this.vs = vs;
    const nu = us.length, nv = vs.length;
    this.nodes = new Array(nu * nv);
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const o = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, u: 0, v: 0 };
        surface(us[i], vs[j], o);
        o.u = us[i];
        o.v = vs[j];
        this.nodes[j * nu + i] = o;
      }
    }
    this.uvOf = uvOf ?? ((p) => [p.u, p.v]);
    this.fields = new Map();
  }

  values(fn) {
    let f = this.fields.get(fn);
    if (!f) {
      f = new Float32Array(this.nodes.length);
      for (let k = 0; k < f.length; k++) f[k] = fn(this.nodes[k]);
      this.fields.set(fn, f);
    }
    return f;
  }

  // clips: [fn, sign, inset]; keeps sign * fn - inset > 0. Writes the skin to `out`
  // and, for every cut edge, a rolled lip plus a wall going in by `depth` (to `wall`).
  // plain: only the wall, and only where the depth is above zero.
  panel(clips, out, opts = {}) {
    const { us, vs, nodes, surface } = this;
    const { offset = 0, ao, wall, depth = 0.010, floor = 0.006, lip = 0.0016, flip = false, edges = true, wallAo = 0.25, plain = false, uvOf = this.uvOf } = opts;
    const nu = us.length, nv = vs.length;
    const C = clips.map(([fn, sign, inset = 0]) => ({ fn, sign, inset, f: this.values(fn) }));
    const nodeIndex = new Int32Array(nodes.length).fill(-1);
    const cutIndex = new Map();
    const verts = [], rim = [];
    const emit = (p, isRim) => {
      const [tu, tv] = uvOf(p);
      const s = flip ? -1 : 1;
      const id = out.vert(p.x + p.nx * offset, p.y + p.ny * offset, p.z + p.nz * offset,
        p.nx * s, p.ny * s, p.nz * s, tu, tv, ao ? (typeof ao === 'number' ? ao : ao(p)) : 1);
      verts.push(p);
      rim.push(isRim);
      return id;
    };
    const base = out.count;
    const nodeVert = (k) => {
      if (nodeIndex[k] < 0) {
        const i = k % nu, j = (k / nu) | 0;
        nodeIndex[k] = emit(nodes[k], cutNode[k] === 1 || i === 0 || j === 0 || i === nu - 1 || j === nv - 1);
      }
      return nodeIndex[k];
    };
    // Corners of cut cells, known before the first triangle: a whole cell is walked before its
    // cut neighbour, and the edge they share must be seen from both sides or it grows a wall.
    const cutNode = new Uint8Array(nodes.length);
    if (edges) {
      for (const { sign, inset, f } of C) {
        for (let j = 0, k = 0; j < nv - 1; j++, k++) {
          for (let i = 0; i < nu - 1; i++, k++) {
            const a = sign * f[k] > inset;
            if (a !== sign * f[k + 1] > inset || a !== sign * f[k + nu] > inset || a !== sign * f[k + nu + 1] > inset) {
              cutNode[k] = cutNode[k + 1] = cutNode[k + nu] = cutNode[k + nu + 1] = 1;
            }
          }
        }
      }
    }
    const edgesMap = new Map();
    const edge = (a, b) => {
      if (!rim[a - base] || !rim[b - base]) return;
      const back = b * 4194304 + a;
      if (edgesMap.has(back)) edgesMap.delete(back);
      else edgesMap.set(a * 4194304 + b, [a, b]);
    };
    const tri = (a, b, c) => {
      if (a === b || b === c || a === c) return;
      if (flip) out.tri(a, c, b);
      else out.tri(a, b, c);
      edge(a, b); edge(b, c); edge(c, a);
    };
    const cross = (c, p, q) => {
      // Deterministic order, so neighbouring cells find the identical point.
      if (p.u > q.u || (p.u === q.u && p.v > q.v)) [p, q] = [q, p];
      let a = 0, b = 1, fa = c.sign * c.fn(p) - c.inset, fb = c.sign * c.fn(q) - c.inset;
      const o = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, u: 0, v: 0 };
      let t = 0.5;
      for (let k = 0; k < 9; k++) {
        t = k < 7 ? clamp(a + ((b - a) * fa) / (fa - fb || 1e-9), a + (b - a) * 0.02, b - (b - a) * 0.02) : t;
        const u = p.u + (q.u - p.u) * t, v = p.v + (q.v - p.v) * t;
        surface(u, v, o);
        o.u = u;
        o.v = v;
        const f = c.sign * c.fn(o) - c.inset;
        if (Math.abs(f) < 1e-5) break;
        if (f > 0 === fa > 0) { a = t; fa = f; fb *= 0.6; } else { b = t; fb = f; fa *= 0.6; }
      }
      o.cut = true;
      return o;
    };
    const cutVert = (p) => {
      const key = `${Math.round(p.u * 2e5)},${Math.round(p.v * 2e5)}`;
      let id = cutIndex.get(key);
      if (id === undefined) {
        id = emit(p, true);
        cutIndex.set(key, id);
      }
      return id;
    };

    const quad = [0, 0, 0, 0];
    for (let j = 0; j < nv - 1; j++) {
      for (let i = 0; i < nu - 1; i++) {
        quad[0] = j * nu + i; quad[1] = quad[0] + 1; quad[2] = quad[1] + nu; quad[3] = quad[0] + nu;
        let skip = false, straddle = null;
        for (const c of C) {
          let above = 0;
          for (let k = 0; k < 4; k++) if (c.sign * c.f[quad[k]] - c.inset > 0) above++;
          if (above === 0) { skip = true; break; }
          if (above < 4) (straddle ??= []).push(c);
        }
        if (skip) continue;
        if (!straddle) {
          const a = nodeVert(quad[0]), b = nodeVert(quad[1]), c = nodeVert(quad[2]), d = nodeVert(quad[3]);
          // Split along the flatter diagonal.
          const A = nodes[quad[0]], Bn = nodes[quad[1]], Cn = nodes[quad[2]], Dn = nodes[quad[3]];
          const ac = A.nx * Cn.nx + A.ny * Cn.ny + A.nz * Cn.nz, bd = Bn.nx * Dn.nx + Bn.ny * Dn.ny + Bn.nz * Dn.nz;
          if (ac >= bd) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); }
          continue;
        }
        let poly = quad.map((k) => ({ p: nodes[k], k }));
        for (const c of straddle) {
          const next = [];
          for (let k = 0; k < poly.length; k++) {
            const s = poly[k], e = poly[(k + 1) % poly.length];
            const fs = c.sign * (s.k >= 0 ? c.f[s.k] : c.fn(s.p)) - c.inset, fe = c.sign * (e.k >= 0 ? c.f[e.k] : c.fn(e.p)) - c.inset;
            const on = s.on === c || Math.abs(fs) < 2e-5, one = e.on === c || Math.abs(fe) < 2e-5;
            if (fs > 0 || on) next.push(s);
            if (!on && !one && fs > 0 !== fe > 0) next.push({ p: cross(c, s.p, e.p), k: -1, on: c });
          }
          poly = next;
          if (poly.length < 3) break;
        }
        if (poly.length < 3) continue;
        const ids = poly.map((q) => (q.k >= 0 ? nodeVert(q.k) : cutVert(q.p)));
        for (let k = 1; k < ids.length - 1; k++) tri(ids[0], ids[k], ids[k + 1]);
      }
    }
    if (!edges) return this;

    // Outward direction in the tangent plane at every rim vertex.
    const deepOf = (v) => (typeof depth === 'function' ? depth(v) : depth);
    const dir = new Map();
    const loops = [];
    for (const [a, b] of edgesMap.values()) {
      const p = verts[a - base], q = verts[b - base];
      if (Math.abs(p.x) < 1e-4 && Math.abs(q.x) < 1e-4) continue; // centreline weld
      const ex = q.x - p.x, ey = q.y - p.y, ez = q.z - p.z, l = Math.hypot(ex, ey, ez);
      if (l < 1e-7 || (plain && !(deepOf(p) > 0 && deepOf(q) > 0))) continue;
      loops.push([a, b]);
      for (const id of [a, b]) {
        const v = verts[id - base];
        const t = [(ey * v.nz - ez * v.ny) / l, (ez * v.nx - ex * v.nz) / l, (ex * v.ny - ey * v.nx) / l];
        const s = dir.get(id);
        if (s) for (let k = 0; k < 3; k++) s[k] += t[k];
        else dir.set(id, t);
      }
    }
    const ring = new Map();
    const target = wall ?? out;
    for (const [id, t] of dir) {
      const v = verts[id - base], l = Math.hypot(t[0], t[1], t[2]) || 1;
      for (let k = 0; k < 3; k++) t[k] /= l;
      if (Math.abs(v.x) < 1e-4) { // keep the lip on the centreline plane
        t[0] = 0;
        const m = Math.hypot(t[1], t[2]) || 1;
        t[1] /= m; t[2] /= m;
      }
      const dep = deepOf(v), foot = typeof floor === 'function' ? floor(v) : floor;
      const at = (part, dt, dn, nt, nn, a) => part.vert(
        v.x + t[0] * dt + v.nx * (dn + offset), v.y + t[1] * dt + v.ny * (dn + offset), v.z + t[2] * dt + v.nz * (dn + offset),
        t[0] * nt + v.nx * nn, t[1] * nt + v.ny * nn, t[2] * nt + v.nz * nn, ...uvOf(v), a);
      if (plain) { ring.set(id, [at(target, 0, 0, 1, 0.2, 0.5), at(target, foot, -dep, 1, 0, 0.1)]); continue; }
      ring.set(id, [
        at(out, lip, -lip, 0.75, 0.66, 0.18),
        at(out, lip, -Math.min(dep, 0.0035), 1, 0, 0.12),
        at(target, lip, -Math.min(dep, 0.0035), 1, 0, 0.4),
        at(target, lip, -dep, 1, 0, wallAo),
        at(target, lip + foot, -dep, 0, 1, 0.1),
      ]);
    }
    for (const [a, b] of loops) {
      const p = ring.get(a), q = ring.get(b);
      if (plain) { target.quad(q[0], p[0], p[1], q[1]); continue; }
      out.quad(b, a, p[0], q[0]);
      out.quad(q[0], p[0], p[1], q[1]);
      target.quad(q[2], p[2], p[3], q[3]);
      if (floor) target.quad(q[3], p[3], p[4], q[4]);
    }
    return this;
  }
}

// ---------------------------------------------------------------- solids
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Sweep a closed 2D section [[a, b], ...] (counter-clockwise) along frames
// {o, x, y} so that point = o + x*a*sx + y*b*sy. Smooth or faceted round the section.
export function loft(part, section, frames, { caps = true, hard = false, flat = false, ao = 1, uvScale = 1 } = {}) {
  const n = section.length;
  const rows = frames.map((f) => section.map(([a, b]) => V().copy(f.o).addScaledVector(f.x, a * (f.sx ?? 1)).addScaledVector(f.y, b * (f.sy ?? 1))));
  const e1 = V(), e2 = V(), nn = V();
  const m = rows.length;
  let run = 0;
  const lens = rows.map((r, k) => (k ? (run += r[0].distanceTo(rows[k - 1][0])) : 0));
  const across = [0];
  for (let k = 1; k <= n; k++) across.push(across[k - 1] + Math.hypot(section[k % n][0] - section[k - 1][0], section[k % n][1] - section[k - 1][1]));
  const normalAt = (r, k, dk) => { // face-ish normal around vertex k, using neighbours k-dk0..k+dk1
    e1.subVectors(rows[r][(k + dk[1] + n) % n], rows[r][(k + dk[0] + n) % n]);
    e2.subVectors(rows[Math.min(r + 1, m - 1)][k], rows[Math.max(r - 1, 0)][k]);
    nn.crossVectors(e1, e2);
    if (nn.lengthSq() < 1e-16) nn.crossVectors(frames[r].x, frames[r].y);
    return nn.normalize();
  };
  if (flat) {
    for (let k = 0; k < n; k++) {
      for (let r = 0; r < m - 1; r++) {
        const q = [rows[r][k], rows[r][(k + 1) % n], rows[r + 1][(k + 1) % n], rows[r + 1][k]];
        nn.crossVectors(e1.subVectors(q[2], q[0]), e2.subVectors(q[3], q[1])).normalize();
        const uv = [[k, r], [k + 1, r], [k + 1, r + 1], [k, r + 1]];
        part.quad(...q.map((c, o) => part.vert(c.x, c.y, c.z, nn.x, nn.y, nn.z, across[uv[o][0]] * uvScale, lens[uv[o][1]] * uvScale, ao)));
      }
    }
  } else if (hard) {
    for (let k = 0; k < n; k++) {
      const ids = [];
      for (let r = 0; r < m; r++) {
        const a = rows[r][k], b = rows[r][(k + 1) % n];
        const q = normalAt(r, k, [0, 1]).clone();
        ids.push(part.vert(a.x, a.y, a.z, q.x, q.y, q.z, across[k] * uvScale, lens[r] * uvScale, ao),
          part.vert(b.x, b.y, b.z, q.x, q.y, q.z, across[k + 1] * uvScale, lens[r] * uvScale, ao));
      }
      for (let r = 0; r < m - 1; r++) part.quad(ids[r * 2], ids[r * 2 + 1], ids[r * 2 + 3], ids[r * 2 + 2]);
    }
  } else {
    const ids = rows.map((row, r) => {
      const line = [];
      for (let k = 0; k <= n; k++) {
        const a = row[k % n], q = normalAt(r, k % n, [-1, 1]);
        line.push(part.vert(a.x, a.y, a.z, q.x, q.y, q.z, across[k] * uvScale, lens[r] * uvScale, ao));
      }
      return line;
    });
    for (let r = 0; r < m - 1; r++) for (let k = 0; k < n; k++) part.quad(ids[r][k], ids[r][k + 1], ids[r + 1][k + 1], ids[r + 1][k]);
  }
  if (caps) {
    for (const [r, s] of [[0, -1], [m - 1, 1]]) {
      const c = V();
      rows[r].forEach((q) => c.add(q));
      c.divideScalar(n);
      const near = rows[r === 0 ? Math.min(1, m - 1) : Math.max(0, m - 2)], cn = V();
      near.forEach((q) => cn.add(q));
      const axis = c.clone().sub(cn.divideScalar(n)).normalize();
      const mid = part.vert(c.x, c.y, c.z, axis.x, axis.y, axis.z, 0, 0, ao);
      const ids = rows[r].map((q) => part.vert(q.x, q.y, q.z, axis.x, axis.y, axis.z, 0, 0, ao));
      for (let k = 0; k < n; k++) {
        if (s < 0) part.tri(mid, ids[(k + 1) % n], ids[k]);
        else part.tri(mid, ids[k], ids[(k + 1) % n]);
      }
    }
  }
  return part;
}

export const rectSection = (w, h, r = 0, steps = 3) => {
  const out = [], a = w / 2, b = h / 2;
  if (!r) return [[a, -b], [a, b], [-a, b], [-a, -b]];
  for (const [cx, cy, s] of [[a - r, -b + r, -1], [a - r, b - r, 0], [-a + r, b - r, 1], [-a + r, -b + r, 2]]) {
    for (let k = 0; k <= steps; k++) {
      const t = (s + k / steps) * Math.PI / 2;
      out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]);
    }
  }
  return out;
};
export const ngon = (n, r, phase = 0) => Array.from({ length: n }, (_, k) => {
  const a = phase + (k / n) * Math.PI * 2;
  return [Math.cos(a) * r, Math.sin(a) * r];
});

// Closed loops of dense points (arrays of [x, y, z]) skinned smoothly; `cap` fans the ends.
export function skin(part, loops, { closed = true, caps = true, ao = 1 } = {}) {
  const m = loops.length, n = loops[0].length, e1 = V(), e2 = V(), q = V();
  const get = (r, k) => loops[clamp(r, 0, m - 1)][closed ? (k + n) % n : clamp(k, 0, n - 1)];
  const cols = closed ? n + 1 : n;
  const ids = [];
  let along = 0;
  for (let r = 0; r < m; r++) {
    if (r) along += Math.hypot(...loops[r][0].map((c, a) => c - loops[r - 1][0][a]));
    let across = 0;
    for (let k = 0; k < cols; k++) {
      const p = get(r, k), a = get(r, k + 1), b = get(r, k - 1), c = get(r + 1, k), d = get(r - 1, k);
      if (k) across += Math.hypot(...p.map((x, i) => x - b[i]));
      e1.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      e2.set(c[0] - d[0], c[1] - d[1], c[2] - d[2]);
      q.crossVectors(e1, e2).normalize();
      ids.push(part.vert(p[0], p[1], p[2], q.x, q.y, q.z, across, along, typeof ao === 'function' ? ao(p, r / (m - 1), k / n) : ao));
    }
  }
  for (let r = 0; r < m - 1; r++) for (let k = 0; k < cols - 1; k++) {
    const o = r * cols + k;
    part.quad(ids[o], ids[o + 1], ids[o + cols + 1], ids[o + cols]);
  }
  if (caps && closed) for (const [r, s] of [[0, -1], [m - 1, 1]]) {
    const L = loops[r], c = [0, 1, 2].map((a) => L.reduce((t, p) => t + p[a], 0) / n);
    const N = loops[r ? r - 1 : 1], d = [0, 1, 2].map((a) => c[a] - N.reduce((t, p) => t + p[a], 0) / n), l = Math.hypot(...d) || 1;
    const mid = part.vert(...c, d[0] / l, d[1] / l, d[2] / l);
    const ring = L.map((p) => part.vert(...p, d[0] / l, d[1] / l, d[2] / l));
    for (let k = 0; k < n; k++) {
      if (s < 0) part.tri(mid, ring[(k + 1) % n], ring[k]);
      else part.tri(mid, ring[k], ring[(k + 1) % n]);
    }
  }
  return part;
}

// Frames along a point list with a steady reference "up".
export function framesAlong(points, up = V(0, 1, 0), scale) {
  const m = points.length, t = V();
  return points.map((p, k) => {
    t.subVectors(points[Math.min(k + 1, m - 1)], points[Math.max(k - 1, 0)]).normalize();
    const x = V().crossVectors(up, t).normalize();
    const y = V().crossVectors(t, x).normalize();
    const s = scale ? scale(k / (m - 1)) : 1;
    return { o: p, x, y, sx: Array.isArray(s) ? s[0] : s, sy: Array.isArray(s) ? s[1] : s };
  });
}
export const tube = (part, points, r, n = 8, opts) => loft(part, ngon(n, 1), framesAlong(points, opts?.up, (t) => (typeof r === 'function' ? r(t) : r)), opts);

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
export const place = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(
  V(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), Array.isArray(s) ? V(...s) : V(s, s, s));

// Box with a small bevel that catches light.
export function box(part, w, h, d, m, bevel = 0.002, ao = 1) {
  const g = new Part();
  const b = Math.min(bevel, w / 3, h / 3, d / 3);
  const sect = [[w / 2 - b, -h / 2], [w / 2, -h / 2 + b], [w / 2, h / 2 - b], [w / 2 - b, h / 2], [-w / 2 + b, h / 2], [-w / 2, h / 2 - b], [-w / 2, -h / 2 + b], [-w / 2 + b, -h / 2]];
  const X = V(1, 0, 0), Y = V(0, 1, 0);
  loft(g, sect, [
    { o: V(0, 0, -d / 2), x: X, y: Y, sx: 1 - (2 * b) / w, sy: 1 - (2 * b) / h },
    { o: V(0, 0, -d / 2 + b), x: X, y: Y }, { o: V(0, 0, d / 2 - b), x: X, y: Y },
    { o: V(0, 0, d / 2), x: X, y: Y, sx: 1 - (2 * b) / w, sy: 1 - (2 * b) / h },
  ], { flat: true, ao });
  return transformInto(part, g, m);
}

export function transformInto(part, g, m) {
  const p = V(), nm = new THREE.Matrix3().getNormalMatrix(m), base = part.count;
  for (let k = 0; k < g.count; k++) {
    p.fromArray(g.p, k * 3).applyMatrix4(m);
    const q = V().fromArray(g.n, k * 3).applyMatrix3(nm).normalize();
    part.vert(p.x, p.y, p.z, q.x, q.y, q.z, g.t[k * 2], g.t[k * 2 + 1], g.a[k]);
  }
  for (const k of g.i) part.i.push(k + base);
  return part;
}

// Surface of revolution about the X axis from [[x, r], ...]. Normals face away from
// the axis where x increases along the profile; `flip` reverses them.
export function lathe(part, profile, seg, { crease = 0.6, ao = 1, uv, arc = Math.PI * 2, start = 0, flip = false } = {}) {
  const n = profile.length;
  const seg2 = [];
  let len = 0;
  for (let k = 0; k < n - 1; k++) {
    const dx = profile[k + 1][0] - profile[k][0], dr = profile[k + 1][1] - profile[k][1], l = Math.hypot(dx, dr) || 1;
    seg2.push([dr / l, -dx / l, len, (len += l)]);
  }
  const s = flip ? -1 : 1;
  for (let k = 0; k < n - 1; k++) {
    const a = seg2[k], prev = seg2[k - 1], next = seg2[k + 1];
    const join = (o) => (o && Math.acos(clamp(a[0] * o[0] + a[1] * o[1], -1, 1)) < crease ? o : a);
    const pa = join(prev), nb = join(next);
    const n0 = [a[0] + pa[0], a[1] + pa[1]], n1 = [a[0] + nb[0], a[1] + nb[1]];
    for (const q of [n0, n1]) { const l = Math.hypot(...q); q[0] /= l; q[1] /= l; }
    const row = [];
    for (let j = 0; j <= seg; j++) {
      const t = start + (j / seg) * arc, c = Math.cos(t), d = Math.sin(t);
      for (const [q, nn, along] of [[profile[k], n0, a[2]], [profile[k + 1], n1, a[3]]]) {
        const [tu, tv] = uv ? uv(j / seg, along / len, q, t) : [j / seg, along / len];
        row.push(part.vert(q[0], q[1] * c, q[1] * d, -nn[0] * s, -nn[1] * c * s, -nn[1] * d * s, tu, tv, typeof ao === 'function' ? ao(q) : ao));
      }
    }
    for (let j = 0; j < seg; j++) {
      const i = j * 2;
      if (flip) part.quad(row[i], row[i + 1], row[i + 3], row[i + 2]);
      else part.quad(row[i], row[i + 2], row[i + 3], row[i + 1]);
    }
  }
  return part;
}
