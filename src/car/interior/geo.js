import * as THREE from 'three';

// Small modelling kit for the cabin. Every builder returns a Part: indexed
// triangles with smooth normals and UVs measured in metres, so one leather or
// carbon texture keeps its true scale on every piece.

export class Part {
  constructor(pos, nrm, uv, idx) {
    this.pos = pos;
    this.nrm = nrm;
    this.uv = uv;
    this.idx = idx;
    this.col = null;
    this.stride = 1;
  }

  get count() { return this.pos.length / 3; }

  // Moves vertices through fn(p) (mutates a 3-array) and rebuilds the normals.
  warp(fn, crease) {
    const p = [0, 0, 0], a = this.pos;
    for (let i = 0; i < a.length; i += 3) {
      p[0] = a[i]; p[1] = a[i + 1]; p[2] = a[i + 2];
      fn(p);
      a[i] = p[0]; a[i + 1] = p[1]; a[i + 2] = p[2];
    }
    return renormal(this, crease);
  }

  apply(m) {
    const e = m.elements, a = this.pos, n = this.nrm;
    const nm = new THREE.Matrix3().getNormalMatrix(m).elements;
    for (let i = 0; i < a.length; i += 3) {
      const x = a[i], y = a[i + 1], z = a[i + 2];
      a[i] = e[0] * x + e[4] * y + e[8] * z + e[12];
      a[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      a[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const u = n[i], v = n[i + 1], w = n[i + 2];
      const nx = nm[0] * u + nm[3] * v + nm[6] * w;
      const ny = nm[1] * u + nm[4] * v + nm[7] * w;
      const nz = nm[2] * u + nm[5] * v + nm[8] * w;
      const l = Math.hypot(nx, ny, nz) || 1;
      n[i] = nx / l; n[i + 1] = ny / l; n[i + 2] = nz / l;
    }
    if (m.determinant() < 0) this.flip(false);
    return this;
  }

  move(x, y, z) { return this.apply(M.makeTranslation(x, y, z)); }

  place(x, y, z, rx = 0, ry = 0, rz = 0, order = 'XYZ', s = 1) {
    Q.setFromEuler(E.set(rx, ry, rz, order));
    return this.apply(M.compose(V.set(x, y, z), Q, S.setScalar(s)));
  }

  flip(normals = true) {
    const t = this.idx;
    for (let i = 0; i < t.length; i += 3) { const k = t[i]; t[i] = t[i + 1]; t[i + 1] = k; }
    if (normals) for (let i = 0; i < this.nrm.length; i++) this.nrm[i] = -this.nrm[i];
    return this;
  }

  clone() {
    const c = new Part(this.pos.slice(), this.nrm.slice(), this.uv.slice(), this.idx.slice());
    c.col = this.col && this.col.slice();
    c.stride = this.stride;
    c.thin = this.thin;
    return c;
  }

  mirrored() { return this.clone().apply(M.makeScale(-1, 1, 1)); }

  // Per-vertex tint: fn(x, y, z, nx, ny, nz, out) or a constant [r, g, b].
  tint(c) {
    const n = this.count;
    this.col = new Float32Array(n * 3);
    if (typeof c !== 'function') {
      for (let i = 0; i < n; i++) this.col.set(c, i * 3);
      return this;
    }
    const out = [1, 1, 1], p = this.pos, q = this.nrm;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      c(p[k], p[k + 1], p[k + 2], q[k], q[k + 1], q[k + 2], out);
      this.col.set(out, k);
    }
    return this;
  }

  uvScale(su, sv = su) {
    for (let i = 0; i < this.uv.length; i += 2) { this.uv[i] *= su; this.uv[i + 1] *= sv; }
    return this;
  }

  uvSwap(angle = Math.PI / 2) {
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let i = 0; i < this.uv.length; i += 2) {
      const u = this.uv[i], v = this.uv[i + 1];
      this.uv[i] = u * c - v * s;
      this.uv[i + 1] = u * s + v * c;
    }
    return this;
  }
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
const V = new THREE.Vector3(), S = new THREE.Vector3();

export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] ?? 0) - (b[2] ?? 0));

// Area-weighted normals over welded positions. Large flats stay flat and small
// bevels carry the gradient, which is what makes an edge catch the light.
export function renormal(part, crease = 0) {
  const { pos, idx, nrm } = part;
  const nv = pos.length / 3, map = new Map(), rep = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    const x = Math.round(pos[i * 3] * 2e4), y = Math.round(pos[i * 3 + 1] * 2e4), z = Math.round(pos[i * 3 + 2] * 2e4);
    const key = (x + 40000) * 6.4e9 + (y + 40000) * 80000 + (z + 40000);
    const at = map.get(key);
    if (at === undefined) { map.set(key, i); rep[i] = i; } else rep[i] = at;
  }
  const nt = idx.length / 3, fn = new Float32Array(nt * 3), acc = new Float32Array(nv * 3);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    fn[t * 3] = nx; fn[t * 3 + 1] = ny; fn[t * 3 + 2] = nz;
    for (let k = 0; k < 3; k++) {
      const r = rep[idx[t * 3 + k]] * 3;
      acc[r] += nx; acc[r + 1] += ny; acc[r + 2] += nz;
    }
  }
  if (!crease) {
    for (let i = 0; i < nv; i++) {
      const r = rep[i] * 3, l = Math.hypot(acc[r], acc[r + 1], acc[r + 2]) || 1;
      nrm[i * 3] = acc[r] / l; nrm[i * 3 + 1] = acc[r + 1] / l; nrm[i * 3 + 2] = acc[r + 2] / l;
    }
    return part;
  }
  // Creased version: corners average only faces within the crease angle, so the
  // vertices are unshared and the part becomes non-indexed.
  const lists = new Map();
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const r = rep[idx[t * 3 + k]];
    if (!lists.has(r)) lists.set(r, []);
    lists.get(r).push(t);
  }
  const cosc = Math.cos(crease), np = new Float32Array(nt * 9), nn = new Float32Array(nt * 9);
  const nu = new Float32Array(nt * 6), nc = part.col && new Float32Array(nt * 9), ni = new Uint32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const fl = Math.hypot(fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k], o = t * 3 + k;
      let sx = 0, sy = 0, sz = 0;
      for (const q of lists.get(rep[v])) {
        const ql = Math.hypot(fn[q * 3], fn[q * 3 + 1], fn[q * 3 + 2]) || 1;
        const d = (fn[q * 3] * fn[t * 3] + fn[q * 3 + 1] * fn[t * 3 + 1] + fn[q * 3 + 2] * fn[t * 3 + 2]) / (ql * fl);
        if (d >= cosc) { sx += fn[q * 3]; sy += fn[q * 3 + 1]; sz += fn[q * 3 + 2]; }
      }
      const l = Math.hypot(sx, sy, sz) || 1;
      nn[o * 3] = sx / l; nn[o * 3 + 1] = sy / l; nn[o * 3 + 2] = sz / l;
      for (let c = 0; c < 3; c++) { np[o * 3 + c] = pos[v * 3 + c]; if (nc) nc[o * 3 + c] = part.col[v * 3 + c]; }
      nu[o * 2] = part.uv[v * 2]; nu[o * 2 + 1] = part.uv[v * 2 + 1];
      ni[o] = o;
    }
  }
  part.pos = np; part.nrm = nn; part.uv = nu; part.idx = ni; part.col = nc;
  return part;
}

// Skin over rows of points. rows[j][i] = [x, y, z]; all rows share one length.
// Front faces follow (row direction) x (across direction).
export function skin(rows, { closeU = false, closeV = false, capStart = false, capEnd = false, skip = null, flip = false, uv0 = 0 } = {}) {
  const nj = rows.length + (closeV ? 1 : 0), ni = rows[0].length + (closeU ? 1 : 0);
  const at = (j, i) => rows[j % rows.length][i % rows[0].length];
  const pos = new Float32Array(ni * nj * 3), uv = new Float32Array(ni * nj * 2);
  // Metric UVs from the average spacing across all rows and columns.
  const us = new Float32Array(ni), vs = new Float32Array(nj);
  const stepJ = Math.max(1, Math.floor(rows.length / 8)), stepI = Math.max(1, Math.floor(rows[0].length / 8));
  for (let i = 1; i < ni; i++) {
    let s = 0, c = 0;
    for (let j = 0; j < nj; j += stepJ) { s += dist(at(j, i), at(j, i - 1)); c++; }
    us[i] = us[i - 1] + s / c;
  }
  for (let j = 1; j < nj; j++) {
    let s = 0, c = 0;
    for (let i = 0; i < ni; i += stepI) { s += dist(at(j, i), at(j - 1, i)); c++; }
    vs[j] = vs[j - 1] + s / c;
  }
  for (let j = 0, k = 0; j < nj; j++) for (let i = 0; i < ni; i++, k++) {
    const p = at(j, i);
    pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2];
    uv[k * 2] = us[i] + uv0; uv[k * 2 + 1] = vs[j];
  }
  const idx = [];
  for (let j = 0; j < nj - 1; j++) for (let i = 0; i < ni - 1; i++) {
    const a = j * ni + i, b = a + 1, c = a + ni, d = c + 1;
    if (skip) {
      const p = at(j, i), q = at(j + 1, i + 1);
      if (skip((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, i, j)) continue;
    }
    // Shorter diagonal keeps curved strips smooth.
    if (dist(at(j, i), at(j + 1, i + 1)) <= dist(at(j, i + 1), at(j + 1, i))) idx.push(a, c, d, a, d, b);
    else idx.push(a, c, b, b, c, d);
  }
  const part = new Part(pos, gridNormals(pos, idx, ni, nj, closeU, closeV), uv, new Uint32Array(idx));
  const parts = [part];
  if (capStart) parts.push(cap(rows[0], true));
  if (capEnd) parts.push(cap(rows[rows.length - 1], false));
  const out = parts.length > 1 ? join(parts) : part;
  return flip ? out.flip() : out;
}

// Same area weighting as renormal, but a grid already knows its neighbours. A
// corner with zero radius keeps two normals, so it stays a crisp edge.
function gridNormals(pos, idx, ni, nj, closeU, closeV) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z;
    n[b] += x; n[b + 1] += y; n[b + 2] += z;
    n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  const tie = (a, b) => { for (let k = 0; k < 3; k++) n[a * 3 + k] = n[b * 3 + k] = n[a * 3 + k] + n[b * 3 + k]; };
  if (closeU) for (let j = 0; j < nj; j++) tie(j * ni, j * ni + ni - 1);
  if (closeV) for (let i = 0; i < ni; i++) tie(i, (nj - 1) * ni + i);
  for (let j = 0; j < nj; j++) {
    let good = -1;
    for (let i = 0; i < ni; i++) {
      const o = (j * ni + i) * 3, l = Math.hypot(n[o], n[o + 1], n[o + 2]);
      if (l > 1e-13) { n[o] /= l; n[o + 1] /= l; n[o + 2] /= l; good = o; } else if (good >= 0) { n[o] = n[good]; n[o + 1] = n[good + 1]; n[o + 2] = n[good + 2]; } else n[o + 1] = 1;
    }
  }
  return n;
}

function cap(ring, start) {
  const n = ring.length, c = [0, 0, 0];
  for (const p of ring) { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; }
  const pos = new Float32Array((n + 1) * 3), uv = new Float32Array((n + 1) * 2), idx = [];
  pos.set(c, 0);
  const ex = norm(sub(ring[0], c));
  let nz = [0, 0, 0];
  for (let i = 0; i < n; i++) nz = add(nz, cross(sub(ring[i], c), sub(ring[(i + 1) % n], c)));
  const ey = cross(norm(nz), ex);
  ring.forEach((p, i) => {
    pos.set(p, (i + 1) * 3);
    const d = sub(p, c);
    uv[(i + 1) * 2] = dot(d, ex); uv[(i + 1) * 2 + 1] = dot(d, ey);
    if (start) idx.push(0, i + 1, 1 + ((i + 1) % n)); else idx.push(0, 1 + ((i + 1) % n), i + 1);
  });
  nz = norm(nz);
  const nrm = new Float32Array(pos.length), sg = start ? 1 : -1;
  for (let i = 0; i <= n; i++) nrm.set([nz[0] * sg, nz[1] * sg, nz[2] * sg], i * 3);
  return new Part(pos, nrm, uv, new Uint32Array(idx));
}

export function join(parts) {
  let nv = 0, ni = 0, col = false;
  for (const p of parts) { nv += p.count; ni += p.idx.length; col ||= !!p.col; }
  const out = new Part(new Float32Array(nv * 3), new Float32Array(nv * 3), new Float32Array(nv * 2), new Uint32Array(ni));
  if (col) out.col = new Float32Array(nv * 3).fill(1);
  let v = 0, t = 0;
  for (const p of parts) {
    out.pos.set(p.pos, v * 3); out.nrm.set(p.nrm, v * 3); out.uv.set(p.uv, v * 2);
    if (p.col) out.col.set(p.col, v * 3);
    for (let i = 0; i < p.idx.length; i++) out.idx[t + i] = p.idx[i] + v;
    v += p.count; t += p.idx.length;
  }
  return out;
}

// 2D path with rounded corners: points are [x, y, radius?, segments?]. The sample
// count does not depend on the shape, so sections can be skinned together.
export function roundPath(pts, seg = 4, closed = false) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], r = p[2] ?? 0;
    if (!closed && (i === 0 || i === n - 1)) { out.push([p[0], p[1]]); continue; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1];
    const la = Math.hypot(ax, ay) || 1e-9, lb = Math.hypot(bx, by) || 1e-9;
    const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
    const half = Math.acos(cos) / 2;
    const t = Math.min(r / Math.max(Math.tan(half), 1e-3), la * 0.49, lb * 0.49);
    const p0 = [p[0] + (ax / la) * t, p[1] + (ay / la) * t], p1 = [p[0] + (bx / lb) * t, p[1] + (by / lb) * t];
    // Rational quadratic Bezier reproduces the circular fillet exactly.
    const w = Math.sin(half);
    const m = p[3] ?? seg;
    for (let k = 0; k <= m; k++) {
      const s = k / m, A = (1 - s) * (1 - s), B = 2 * s * (1 - s) * w, C = s * s, d = A + B + C;
      out.push([(A * p0[0] + B * p[0] + C * p1[0]) / d, (A * p0[1] + B * p[1] + C * p1[1]) / d]);
    }
  }
  return out;
}

export const rectPath = (w, h, r, seg = 4) => roundPath(
  [[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]], seg, true);

export const ellipsePath = (a, b, n, power = 2) => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / power;
  return [Math.sign(c) * Math.abs(c) ** e * a, Math.sign(s) * Math.abs(s) ** e * b];
});

// Adds points so that no edge of a 2D path is longer than `max`.
export function densify(path, max, closed = false) {
  const out = [], n = path.length, last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = path[i], b = path[(i + 1) % n], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / max));
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  if (!closed) out.push(path[n - 1]);
  return out;
}

const area2 = (o) => o.reduce((s, p, i) => { const q = o[(i + 1) % o.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

// Plate from a closed outline in XY with rounded front (+z) and back edges.
export function plate(outline, z0, z1, bevel = 0.001, seg = 2, { holes = [], back = bevel, maxEdge = 0, cap: caps = 'both' } = {}) {
  // Repeated points (square corners of a rounded path) would trip the triangulator.
  const tidy = (o) => o.filter((p, i) => { const q = o[(i + 1) % o.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-7; });
  const loops = [area2(outline) < 0 ? tidy(outline).reverse() : tidy(outline),
    ...holes.map((h) => (area2(h) > 0 ? tidy(h).reverse() : tidy(h)))];
  const rings = [];
  for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI / 2; rings.push([back * (1 - Math.sin(a)), z0 + back * (1 - Math.cos(a))]); }
  for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI / 2; rings.push([bevel * (1 - Math.cos(a)), z1 - bevel + bevel * Math.sin(a)]); }
  const parts = [], first = [], last = [];
  for (const loop of loops) {
    const n = loop.length, off = loop.map((p, i) => {
      const a = loop[(i + n - 1) % n], b = loop[(i + 1) % n];
      let e1 = [p[1] - a[1], a[0] - p[0]], e2 = [b[1] - p[1], p[0] - b[0]];
      const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
      e1 = [e1[0] / l1, e1[1] / l1]; e2 = [e2[0] / l2, e2[1] / l2];
      const m = [e1[0] + e2[0], e1[1] + e2[1]], d = Math.max(0.35, (m[0] * m[0] + m[1] * m[1]) / 2);
      return [m[0] / d, m[1] / d];
    });
    const rows = rings.map(([inset, z]) => loop.map((p, i) => [p[0] - off[i][0] * inset, p[1] - off[i][1] * inset, z]));
    parts.push(skin(rows, { closeU: true, flip: true }));
    first.push(rows[0]); last.push(rows[rows.length - 1]);
  }
  const face = (ls, up) => {
    const flat = ls.flat();
    const tri = THREE.ShapeUtils.triangulateShape(
      ls[0].map((p) => new THREE.Vector2(p[0], p[1])), ls.slice(1).map((h) => h.map((p) => new THREE.Vector2(p[0], p[1]))));
    const pos = new Float32Array(flat.length * 3), uv = new Float32Array(flat.length * 2), nrm = new Float32Array(flat.length * 3);
    flat.forEach((p, i) => { pos.set(p, i * 3); uv[i * 2] = p[0]; uv[i * 2 + 1] = p[1]; nrm[i * 3 + 2] = up ? 1 : -1; });
    const idx = tri.flatMap(([a, b, c]) => {
      const s = (flat[b][0] - flat[a][0]) * (flat[c][1] - flat[a][1]) - (flat[c][0] - flat[a][0]) * (flat[b][1] - flat[a][1]);
      return (s > 0) === up ? [a, b, c] : [a, c, b];
    });
    const f = new Part(pos, nrm, uv, new Uint32Array(idx));
    return maxEdge ? subdivide(f, maxEdge) : f;
  };
  if (caps !== 'none') parts.push(face(last, true));
  if (caps === 'both') parts.push(face(first, false));
  return join(parts);
}

// Splits every edge longer than `max`; neighbours agree because the choice is per edge.
export function subdivide(part, max) {
  let pos = [...part.pos], uv = [...part.uv], idx = [...part.idx];
  for (let pass = 0; pass < 6; pass++) {
    const mids = new Map(), next = [];
    let split = false;
    const mid = (a, b) => {
      const d = Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
      if (d <= max) return -1;
      const key = a < b ? a * 1e6 + b : b * 1e6 + a;
      let m = mids.get(key);
      if (m === undefined) {
        m = pos.length / 3;
        for (let k = 0; k < 3; k++) pos.push((pos[a * 3 + k] + pos[b * 3 + k]) / 2);
        for (let k = 0; k < 2; k++) uv.push((uv[a * 2 + k] + uv[b * 2 + k]) / 2);
        mids.set(key, m);
        split = true;
      }
      return m;
    };
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2], x = mid(a, b), y = mid(b, c), z = mid(c, a);
      const code = (x >= 0 ? 1 : 0) + (y >= 0 ? 2 : 0) + (z >= 0 ? 4 : 0);
      if (code === 0) next.push(a, b, c);
      else if (code === 7) next.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else if (code === 1) next.push(a, x, c, x, b, c);
      else if (code === 2) next.push(b, y, a, y, c, a);
      else if (code === 4) next.push(c, z, b, z, a, b);
      else if (code === 3) next.push(x, b, y, a, x, y, a, y, c);
      else if (code === 6) next.push(y, c, z, b, y, z, b, z, a);
      else next.push(z, a, x, c, z, x, c, x, b);
    }
    idx = next;
    if (!split) break;
  }
  const p = new Part(new Float32Array(pos), new Float32Array(pos.length), new Float32Array(uv), new Uint32Array(idx));
  return renormal(p);
}

// Soft cushion over a star-shaped outline: flat back at z = 0, domed to +z.
export function pillow(outline, height, { rings = 8, power = 2.6, centre = null, edge = 0 } = {}) {
  const n = outline.length, o = area2(outline) < 0 ? outline.slice().reverse() : outline;
  const c = centre ?? o.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
  const rows = [];
  if (edge) rows.push(o.map((p) => [p[0], p[1], -edge]));
  for (let k = 0; k <= rings; k++) {
    // Rings crowd towards the rim, where the curvature is.
    const t = 1 - (k / rings) ** 1.7, z = height * (1 - t ** power) ** (1 / 2.2);
    rows.push(o.map((p) => [c[0] + (p[0] - c[0]) * t, c[1] + (p[1] - c[1]) * t, z]));
  }
  const part = skin(rows, { closeU: true, flip: true });
  for (let i = 0; i < part.count; i++) { part.uv[i * 2] = part.pos[i * 3]; part.uv[i * 2 + 1] = part.pos[i * 3 + 1]; }
  return part;
}

// Box with truly rounded edges and corners; n = segments per 45 degrees.
export function roundBox(w, h, d, r, n = 2, warp = null) {
  const half = [w / 2, h / 2, d / 2];
  r = Math.min(r, half[0], half[1], half[2]);
  const line = [];
  for (let k = 0; k <= n; k++) line.push(-1 + (k / n) * 0.5 - 0);
  for (let k = 0; k <= n; k++) line.push(0.5 + (k / n) * 0.5);
  const parts = [];
  for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, rows = [];
    for (const b of line) {
      const row = [];
      for (const a of line) {
        const q = [0, 0, 0];
        const ta = a < -0.25 ? -Math.tan((-a - 0.5) * Math.PI / 2) : Math.tan((a - 0.5) * Math.PI / 2);
        const tb = b < -0.25 ? -Math.tan((-b - 0.5) * Math.PI / 2) : Math.tan((b - 0.5) * Math.PI / 2);
        const l = Math.hypot(1, ta, tb);
        q[ax] = sg * (half[ax] - r + r / l);
        q[u] = Math.sign(a) * (half[u] - r) + (r * ta) / l;
        q[v] = Math.sign(b) * (half[v] - r) + (r * tb) / l;
        row.push(q);
      }
      rows.push(row);
    }
    const face = skin(rows, { flip: sg > 0 });
    let o = 0;
    for (const b of line) for (const a of line) {
      const ta = a < -0.25 ? -Math.tan((-a - 0.5) * Math.PI / 2) : Math.tan((a - 0.5) * Math.PI / 2);
      const tb = b < -0.25 ? -Math.tan((-b - 0.5) * Math.PI / 2) : Math.tan((b - 0.5) * Math.PI / 2);
      const l = Math.hypot(1, ta, tb);
      face.nrm[o + ax] = sg / l; face.nrm[o + u] = ta / l; face.nrm[o + v] = tb / l;
      o += 3;
    }
    parts.push(face);
  }
  const box = join(parts);
  return warp ? box.warp(warp) : box;
}

// Slim bar along x whose ends are buried in something: no end faces.
export function bar(w, h, d, r, n = 2) {
  const o = rectPath(d, h, r, 1), rows = [];
  for (let i = 0; i <= n; i++) rows.push(o.map(([z, y]) => [-w / 2 + (w * i) / n, y, z]));
  return skin(rows, { closeU: true });
}

// Profile [[radius, y], ...] revolved around Y.
export function lathe(profile, seg = 32, { arc = Math.PI * 2, start = 0 } = {}) {
  const full = arc > 6.28, rows = [];
  for (let j = 0; j < seg + (full ? 0 : 1); j++) {
    const a = start + (j / seg) * arc, c = Math.cos(a), s = Math.sin(a);
    rows.push(profile.map(([r, y]) => [r * c, y, r * s]));
  }
  return skin(rows, { closeV: full });
}

export function curve(points, count, closed = false, tension = 'centripetal') {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, tension);
  c.arcLengthDivisions = Math.max(60, points.length * 16);
  const out = c.getSpacedPoints(count).map((p) => [p.x, p.y, p.z]);
  if (closed) out.pop();
  return out;
}

// Frames along a path. n leans towards `up`; b = t x n.
export function frames(points, up = [0, 1, 0], closed = false) {
  const n = points.length;
  return points.map((p, i) => {
    const a = closed ? points[(i + n - 1) % n] : points[Math.max(0, i - 1)];
    const b = closed ? points[(i + 1) % n] : points[Math.min(n - 1, i + 1)];
    const t = norm(sub(b, a)), u = typeof up === 'function' ? up(p, i) : up;
    const nn = norm(add(u, t, -dot(u, t)));
    return { p, t, n: nn, b: cross(t, nn) };
  });
}

// section(i, s) -> [[along n, along b], ...] for path sample i (s = 0..1).
export function sweep(points, section, { up, closed = false, caps = true, closeU = true } = {}) {
  const fr = frames(points, up, closed), n = fr.length;
  let secs = fr.map((f, i) => section(i, i / (closed ? n : n - 1)));
  if (closeU && area2(secs[n >> 1]) < 0) secs = secs.map((s) => s.slice().reverse());
  const rows = fr.map((f, i) => secs[i].map(([a, b]) => add(add(f.p, f.n, a), f.b, b)));
  return skin(rows, { closeU, closeV: closed, capStart: caps && !closed && closeU, capEnd: caps && !closed && closeU, flip: true });
}

export const tube = (points, r, seg = 8, opt = {}) => sweep(points, (i, s) => ellipsePath(typeof r === 'function' ? r(s) : r, typeof r === 'function' ? r(s) : r, seg), opt);

// Thread along a polyline. up: surface normal per point (array or constant).
// Each stitch is a small arch with no underside: eight triangles.
export function stitches(points, up, { len = 0.0052, gap = 0.0026, r = 0.0007, slant = 0, lift = 0.0002 } = {}) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + dist(points[i], points[i - 1]));
  const total = cum[cum.length - 1], count = Math.max(1, Math.floor(total / (len + gap)));
  const nv = 8, pos = new Float32Array(count * nv * 3), nrm = new Float32Array(count * nv * 3);
  const uv = new Float32Array(count * nv * 2), idx = new Uint32Array(count * 24);
  let seg = 0;
  for (let s = 0; s < count; s++) {
    const at = (s + 0.5) * (total / count);
    while (seg < points.length - 2 && cum[seg + 1] < at) seg++;
    const f = (at - cum[seg]) / (cum[seg + 1] - cum[seg] || 1), c = mix3(points[seg], points[seg + 1], f);
    const n0 = Array.isArray(up[0]) ? norm(mix3(up[seg], up[Math.min(seg + 1, up.length - 1)], f)) : up;
    let t = norm(sub(points[seg + 1], points[seg]));
    let b = norm(cross(t, n0));
    if (slant) { const cs = Math.cos(slant), sn = Math.sin(slant); t = norm(add([t[0] * cs, t[1] * cs, t[2] * cs], b, sn)); b = norm(cross(t, n0)); }
    const n = cross(b, t), base = s * nv, mid = add(c, n, lift);
    const put = (i, p, q) => { pos.set(p, (base + i) * 3); nrm.set(norm(q), (base + i) * 3); };
    put(0, add(add(mid, t, -len / 2), n, -r * 0.8), add(n, t, -1));
    put(7, add(add(mid, t, len / 2), n, -r * 0.8), add(n, t, 1));
    for (const [o, e] of [[1, -0.3], [4, 0.3]]) {
      const m = add(mid, t, len * e);
      put(o, add(add(m, b, r), n, -r * 0.4), add(b, n, 0.5));
      put(o + 1, add(m, n, r), n);
      put(o + 2, add(add(m, b, -r), n, -r * 0.4), add([-b[0], -b[1], -b[2]], n, 0.5));
    }
    const k = [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 5, 2, 5, 3, 3, 5, 6, 7, 5, 4, 7, 6, 5];
    for (let i = 0; i < 24; i++) idx[s * 24 + i] = base + k[i];
  }
  const part = new Part(pos, nrm, uv, idx);
  part.stride = nv; // baked light is taken once per stitch
  return part;
}

// Re-projects UVs along each triangle's dominant axis, for shapes with no
// natural unwrap. Vertices are split only where the axis changes.
export function boxUV(part) {
  const { pos, nrm, idx, col } = part, map = new Map(), P = [], N = [], U = [], C = [], I = new Uint32Array(idx.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const f = [0, 1, 2].map((k) => Math.abs(nrm[a * 3 + k] + nrm[b * 3 + k] + nrm[c * 3 + k]));
    const ax = f[0] > f[1] && f[0] > f[2] ? 0 : f[1] > f[2] ? 1 : 2;
    for (let k = 0; k < 3; k++) {
      const v = idx[t + k], key = v * 3 + ax;
      let o = map.get(key);
      if (o === undefined) {
        o = P.length / 3;
        map.set(key, o);
        P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
        N.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
        U.push(ax === 0 ? pos[v * 3 + 2] : pos[v * 3], ax === 1 ? pos[v * 3 + 2] : pos[v * 3 + 1]);
        if (col) C.push(col[v * 3], col[v * 3 + 1], col[v * 3 + 2]);
      }
      I[t + k] = o;
    }
  }
  const out = new Part(new Float32Array(P), new Float32Array(N), new Float32Array(U), I);
  if (col) out.col = new Float32Array(C);
  return out;
}

// Collects parts by material and merges each group into one geometry.
export class Kit {
  constructor() { this.groups = new Map(); }

  add(material, part, tint) {
    if (!part) return part;
    if (Array.isArray(part)) { part.forEach((p) => this.add(material, p, tint)); return part; }
    if (tint) part.tint(tint);
    if (!this.groups.has(material)) this.groups.set(material, []);
    this.groups.get(material).push(part);
    return part;
  }

  // Same part on both sides of the car.
  pair(material, part, tint) {
    this.add(material, part, tint);
    this.add(material, part.mirrored());
    return part;
  }

  // Merges another kit through a matrix.
  merge(kit, matrix) {
    for (const [m, parts] of kit.groups) for (const p of parts) this.add(m, matrix ? p.clone().apply(matrix) : p);
    return this;
  }

}

export function toGeometry(part, extra = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(part.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(part.nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2));
  const n = part.count, c = new Uint8Array(n * 4).fill(255);
  if (part.col) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[i * 4 + k] = Math.round(Math.min(1, Math.sqrt(part.col[i * 3 + k])) * 255);
  g.setAttribute('tint', new THREE.BufferAttribute(c, 4, true));
  for (const [name, a] of Object.entries(extra)) g.setAttribute(name, a);
  g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(part.idx) : part.idx, 1));
  return g;
}
