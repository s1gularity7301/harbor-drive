// From solid shapes to lean meshes: contouring that keeps sharp edges, then edge collapse.
import { clamp } from './sdf.mjs';

function eigen(m) { // symmetric 3x3 [xx, xy, xz, yy, yz, zz], Jacobi
  const a = [[m[0], m[1], m[2]], [m[1], m[3], m[4]], [m[2], m[4], m[5]]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 8; sweep++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(a[p][q]) < 1e-12) continue;
    const t0 = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(t0 || 1) / (Math.abs(t0) + Math.sqrt(t0 * t0 + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
  }
  return [[a[0][0], a[1][1], a[2][2]], v];
}
export function gradient(f, x, y, z, e = 0.0015) {
  const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(a, b, c) || 1;
  return [a / l, b / l, c / l];
}

// Dual contouring of f in the box [x0, y0, z0, x1, y1, z1] with cells of size h.
export function contour(f, bounds, h) {
  const [x0, y0, z0] = bounds, B = 8, size = [0, 1, 2].map((i) => Math.ceil((bounds[i + 3] - bounds[i]) / h / B)), N = size.map((s) => s * B + 1);
  const key = (i, j, k) => (k * N[1] + j) * N[0] + i, cells = new Map(), acc = [], quads = [], S = B + 1, reach = B * h * 0.866 * 1.5 + h, val = new Float64Array(S * S * S);
  const add = (i, j, k, p, n) => {
    const id = key(i, j, k); let c = cells.get(id);
    if (c === undefined) { c = acc.length; cells.set(id, c); acc.push({ i, j, k, n: 0, m: [0, 0, 0], a: [0, 0, 0, 0, 0, 0], b: [0, 0, 0], g: [0, 0, 0] }); }
    const q = acc[c], d = n[0] * p[0] + n[1] * p[1] + n[2] * p[2];
    q.n++; for (let t = 0; t < 3; t++) { q.m[t] += p[t]; q.b[t] += n[t] * d; q.g[t] += n[t]; }
    q.a[0] += n[0] * n[0]; q.a[1] += n[0] * n[1]; q.a[2] += n[0] * n[2]; q.a[3] += n[1] * n[1]; q.a[4] += n[1] * n[2]; q.a[5] += n[2] * n[2];
    return c;
  };
  for (let bk = 0; bk < size[2]; bk++) for (let bj = 0; bj < size[1]; bj++) for (let bi = 0; bi < size[0]; bi++) {
    const ox = x0 + bi * B * h, oy = y0 + bj * B * h, oz = z0 + bk * B * h, half = (B * h) / 2;
    if (Math.abs(f(ox + half, oy + half, oz + half)) > reach) continue;
    for (let k = 0; k < S; k++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) val[(k * S + j) * S + i] = f(ox + i * h, oy + j * h, oz + k * h);
    for (let k = 0; k < S; k++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const a = val[(k * S + j) * S + i];
      for (let axis = 0; axis < 3; axis++) {
        // Each edge belongs to one block only.
        if ((axis === 0 && (i === B || j === B || k === B)) || (axis === 1 && (j === B || i === B || k === B)) || (axis === 2 && (k === B || i === B || j === B))) continue;
        const b = val[((k + (axis === 2)) * S + j + (axis === 1)) * S + i + (axis === 0)];
        if (a < 0 === b < 0) continue;
        const gi = bi * B + i, gj = bj * B + j, gk = bk * B + k;
        if ((axis !== 0 && gi === 0) || (axis !== 1 && gj === 0) || (axis !== 2 && gk === 0)) continue;
        const p = [ox + i * h, oy + j * h, oz + k * h], at = (t) => { const q = p.slice(); q[axis] += t * h; return q; };
        let lo = 0, hi = 1, vl = a, vh = b, t = 0.5;
        for (let r = 0; r < 7; r++) { t = r < 3 ? lo + ((hi - lo) * vl) / (vl - vh) : (lo + hi) / 2; t = clamp(t, lo + (hi - lo) * 0.02, hi - (hi - lo) * 0.02); const v = f(...at(t)); if (Math.abs(v) < 1e-6) break; if (v < 0 === vl < 0) { lo = t; vl = v; } else { hi = t; vh = v; } }
        const q = at(t), n = gradient(f, ...q, Math.min(0.0015, h * 0.2)), u = (axis + 1) % 3, w = (axis + 2) % 3, ids = [];
        for (const [du, dw] of [[-1, -1], [0, -1], [0, 0], [-1, 0]]) { const c = [gi, gj, gk]; c[u] += du; c[w] += dw; ids.push(add(...c, q, n)); }
        quads.push(a < 0 ? ids : ids.reverse());
      }
    }
  }
  const P = new Float64Array(acc.length * 3);
  acc.forEach((c, v) => {
    const m = c.m.map((x) => x / c.n), r = [0, 1, 2].map((i) => c.b[i] - ([[0, 1, 2], [1, 3, 4], [2, 4, 5]][i]).reduce((s, q, j) => s + c.a[q] * m[j], 0));
    const [w, e] = eigen(c.a), top = Math.max(...w), x = m.slice();
    for (let i = 0; i < 3; i++) if (w[i] > 0.08 * top) { const d = (e[0][i] * r[0] + e[1][i] * r[1] + e[2][i] * r[2]) / w[i]; for (let j = 0; j < 3; j++) x[j] += e[j][i] * d; }
    const o = [x0 + c.i * h, y0 + c.j * h, z0 + c.k * h];
    for (let j = 0; j < 3; j++) P[v * 3 + j] = clamp(x[j], o[j] - h * 0.1, o[j] + h * 1.1);
  });
  const T = [], d2 = (a, b) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
  for (const [a, b, c, d] of quads) if (d2(a, c) <= d2(b, d)) T.push(a, b, c, a, c, d); else T.push(a, b, d, b, c, d);
  return { P, T: Uint32Array.from(T) };
}

// Edge collapse by quadric error until `target` triangles are left or the error grows over `limit` (m).
// `half`: the mesh ends at x = 0 and its rim there stays in that plane.
// kind: a number per triangle (material); borders between kinds stay where they are. Triangles of
// kind -1 are only there to close the shape: they do not count and are left out in the end.
export function simplify({ P, T, kind }, { target = 1000, limit = 1, half = false } = {}) {
  const n = P.length / 3, m = T.length / 3, Q = new Float64Array(n * 10), alive = new Uint8Array(m).fill(1), around = Array.from({ length: n }, () => []), stamp = new Uint32Array(n), gone = new Uint8Array(n), rim = new Uint8Array(n);
  P = P.slice(); T = T.slice();
  const plane = (v, a, b, c, d, w) => { const o = v * 10; Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d; Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d; Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d; };
  const normal = (a, b, c) => { const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  let count = 0, area = 0; const edges = new Map(), sides = new Map();
  for (let t = 0; t < m; t++) {
    const v = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) { alive[t] = 0; continue; }
    const q = normal(...v), l = Math.hypot(...q); if (kind?.[t] !== -1) count++; area += l / 2;
    for (const a of v) around[a].push(t);
    if (l > 1e-14) { const [a, b, c] = q.map((x) => x / l), d = -(a * P[v[0] * 3] + b * P[v[0] * 3 + 1] + c * P[v[0] * 3 + 2]); for (const x of v) plane(x, a, b, c, d, (kind?.[t] === -1 ? 0.05 : 1) * l / 2); }
    for (let i = 0; i < 3; i++) { const a = Math.min(v[i], v[(i + 1) % 3]), b = Math.max(v[i], v[(i + 1) % 3]), k = a * n + b; edges.set(k, (edges.get(k) || 0) + 1);
      if (kind) { const o = sides.get(k); if (o === undefined) sides.set(k, t); else if (kind[o] !== kind[t]) { // a wall along the border
        const f = normal(T[o * 3], T[o * 3 + 1], T[o * 3 + 2]), g = q.map((x, j) => x + f[j]), e = [0, 1, 2].map((j) => P[b * 3 + j] - P[a * 3 + j]), w = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], n1 = Math.hypot(...w); if (n1 > 1e-14) { const [x, y, z] = w.map((s) => s / n1), d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]), power = 6 * (e[0] ** 2 + e[1] ** 2 + e[2] ** 2); plane(a, x, y, z, d, power); plane(b, x, y, z, d, power); }
      } }
    }
  }
  if (half) for (const [k, c] of edges) if (c === 1) for (const v of [Math.floor(k / n), k % n]) { rim[v] = 1; P[v * 3] = 0; plane(v, 1, 0, 0, 0, 1); }
  const cost = (o, p, x, y, z) => { const q = (i) => Q[o * 10 + i] + Q[p * 10 + i]; return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9); };
  const heap = [], less = (a, b) => a[0] < b[0];
  const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], heap[i])) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return top; };
  const consider = (a, b) => {
    const q = (i) => Q[a * 10 + i] + Q[b * 10 + i], A = q(0), B = q(1), C = q(2), D = q(4), E = q(5), F = q(7), det = A * (D * F - E * E) - B * (B * F - E * C) + C * (B * E - D * C);
    const mid = [0, 1, 2].map((i) => (P[a * 3 + i] + P[b * 3 + i]) / 2), len = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    let best = null, low = Infinity; const tryAt = (x) => { if (rim[a] || rim[b]) x[0] = 0; const c = Math.max(0, cost(a, b, ...x)); if (c < low - 1e-15) { low = c; best = x; } };
    const s = A + D + F;
    if (Math.abs(det) > 1e-4 * s * s * s) { const r = [-q(3), -q(6), -q(8)], x = [(r[0] * (D * F - E * E) - B * (r[1] * F - E * r[2]) + C * (r[1] * E - D * r[2])) / det, (A * (r[1] * F - E * r[2]) - r[0] * (B * F - E * C) + C * (B * r[2] - r[1] * C)) / det, (A * (D * r[2] - r[1] * E) - B * (B * r[2] - r[1] * C) + r[0] * (B * E - D * C)) / det]; if (Math.hypot(x[0] - mid[0], x[1] - mid[1], x[2] - mid[2]) < len * 1.5) tryAt(x); }
    tryAt(mid); tryAt([P[a * 3], P[a * 3 + 1], P[a * 3 + 2]]); tryAt([P[b * 3], P[b * 3 + 1], P[b * 3 + 2]]);
    push([low + len * len * 1e-9, a, b, stamp[a], stamp[b], best, low / Math.max(1e-9, A + D + F)]); // a very small preference for short edges
  };
  for (const k of edges.keys()) consider(Math.floor(k / n), k % n);
  while (count > target && heap.length) {
    const [, a, b, sa, sb, to, err] = pop();
    if (gone[a] || gone[b] || stamp[a] !== sa || stamp[b] !== sb) continue;
    if (Math.sqrt(err) > limit) break;
    // Neighbours both share must be exactly the tips of the shared triangles, and nothing may flip.
    const near = (v) => { const s = new Set(); for (const t of around[v]) if (alive[t]) for (let i = 0; i < 3; i++) if (T[t * 3 + i] !== v) s.add(T[t * 3 + i]); return s; };
    const na = near(a), nb = near(b); let shared = 0, faces = 0; for (const v of na) if (nb.has(v)) shared++;
    for (const t of around[a]) if (alive[t] && (T[t * 3] === b || T[t * 3 + 1] === b || T[t * 3 + 2] === b)) faces++;
    if (shared !== faces || (rim[a] && rim[b] && faces !== 1)) continue;
    const old = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2], P[b * 3], P[b * 3 + 1], P[b * 3 + 2]]; let bad = false; const list = [];
    for (const v of [a, b]) for (const t of around[v]) if (alive[t]) { const q = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]]; if (q.includes(a) && q.includes(b)) continue; list.push([q, normal(...q)]); }
    for (let i = 0; i < 3; i++) P[a * 3 + i] = P[b * 3 + i] = to[i];
    for (const [q, w] of list) { const v = normal(...q), l = Math.hypot(...v), k = Math.hypot(...w); if (l < 1e-13 || v[0] * w[0] + v[1] * w[1] + v[2] * w[2] < 0.25 * l * k) { bad = true; break; } }
    if (bad) { for (let i = 0; i < 3; i++) { P[a * 3 + i] = old[i]; P[b * 3 + i] = old[i + 3]; } continue; }
    for (const t of around[b]) if (alive[t]) { for (let i = 0; i < 3; i++) if (T[t * 3 + i] === b) T[t * 3 + i] = a; const q = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]]; if (q[0] === q[1] || q[1] === q[2] || q[0] === q[2]) { alive[t] = 0; if (kind?.[t] !== -1) count--; } else around[a].push(t); }
    around[a] = [...new Set(around[a])].filter((t) => alive[t]); around[b] = []; gone[b] = 1; rim[a] |= rim[b]; stamp[a]++;
    for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    for (const v of near(a)) consider(a, v);
  }
  const map = new Int32Array(n).fill(-1), outP = [], outT = [], outK = [];
  for (let t = 0; t < m; t++) if (alive[t] && kind) outK.push(kind[t]);
  for (let t = 0; t < m; t++) if (alive[t]) for (let i = 0; i < 3; i++) { const v = T[t * 3 + i]; if (map[v] < 0) { map[v] = outP.length / 3; outP.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } outT.push(map[v]); }
  return { P: Float64Array.from(outP), T: Uint32Array.from(outT), ...(kind ? { kind: Int8Array.from(outK) } : {}) };
}
