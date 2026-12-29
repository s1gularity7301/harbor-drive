// The circuit centreline: closed centripetal Catmull-Rom through the researched
// control points, resampled by true arc length into flat tables.
//
// The road surface is ruled: at arc length s the cross-section lies in the
// vertical plane square to the plan heading, so
//   height(s, l) = y(s) + l * tan(bank(s)),   l = plan distance, + = left.
// Physics, the road mesh and the terrain all evaluate this one definition. Free of
// three.js, because workers need the line too: `vector` makes what sample() fills.
import { mod } from '../core/math.js';
import data from '../../docs/research/track-points.json' with { type: 'json' };

const POINTS = data.points;
const COUNT = POINTS.length;

// Section names shared with other departments: [name, first control point].
// Fractions fall between two control points.
const SECTION_STARTS = [
  ['harbour', 0], ['village', 3.6], ['hairpin1', 9], ['terrace', 11.4], ['hairpin2', 13.6],
  ['upper', 16], ['tunnel', 21], ['cliff', 23], ['bridge', 31], ['harbour_entry', 33],
];

function buildSegments() {
  const segments = [];
  const at = (i) => POINTS[mod(i, COUNT)];
  for (let i = 0; i < COUNT; i++) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const knot = (a, b) => Math.sqrt(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
    const d0 = knot(p[0], p[1]), d1 = knot(p[1], p[2]), d2 = knot(p[2], p[3]);
    const axis = (k) => {
      const [a, b, c, d] = p.map((q) => q[k]);
      const m1 = ((b - a) / d0 - (c - a) / (d0 + d1) + (c - b) / d1) * d1;
      const m2 = ((c - b) / d1 - (d - b) / (d1 + d2) + (d - c) / d2) * d1;
      return [b, m1, -3 * b + 3 * c - 2 * m1 - m2, 2 * b - 2 * c + m1 + m2];
    };
    segments.push({ x: axis('x'), y: axis('y'), z: axis('z') });
  }
  return segments;
}

const value = (c, t) => c[0] + t * (c[1] + t * (c[2] + t * c[3]));
const slope = (c, t) => c[1] + t * (2 * c[2] + 3 * t * c[3]);

// Monotone cubic through (s, v) on a loop, so width never overshoots.
function periodicPchip(xs, ys, period) {
  const n = xs.length;
  const h = xs.map((x, i) => (i === n - 1 ? xs[0] + period : xs[i + 1]) - x);
  const d = ys.map((y, i) => (ys[(i + 1) % n] - y) / h[i]);
  const m = ys.map((_, i) => {
    const a = d[(i + n - 1) % n], b = d[i];
    if (a * b <= 0) return 0;
    const ha = h[(i + n - 1) % n], hb = h[i];
    const w1 = 2 * hb + ha, w2 = hb + 2 * ha;
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  return (x, i) => {
    const t = (x - xs[i]) / h[i], t2 = t * t, t3 = t2 * t, j = (i + 1) % n;
    return ys[i] * (2 * t3 - 3 * t2 + 1) + m[i] * h[i] * (t3 - 2 * t2 + t)
      + ys[j] * (3 * t2 - 2 * t3) + m[j] * h[i] * (t3 - t2);
  };
}

export function smoothLoop(src, sigma) {
  const n = src.length, r = Math.ceil(sigma * 3), out = new Float64Array(n);
  const kernel = new Float64Array(2 * r + 1);
  let sum = 0;
  for (let k = -r; k <= r; k++) {
    const w = Math.exp((-0.5 * k * k) / (sigma * sigma));
    kernel[k + r] = w;
    sum += w;
  }
  const loop = new Float64Array(n + 2 * r);
  for (let i = 0; i < loop.length; i++) loop[i] = src[(((i - r) % n) + n) % n];
  for (let i = 0; i < n; i++) {
    let acc = kernel[r] * loop[i + r];
    for (let k = 0, j = i, q = i + 2 * r; k < r; k++, j++, q--) acc += kernel[k] * (loop[j] + loop[q]); // the same on both sides
    out[i] = acc / sum;
  }
  return out;
}

export function createLine(vector) {
  const segments = buildSegments();

  // Cumulative arc length on a fine sub-grid, Gauss-Legendre in each cell.
  const SUB = 256;
  const cum = new Float64Array(COUNT * SUB + 1);
  const gauss = [[0.5 - Math.sqrt(0.15), 5 / 18], [0.5, 8 / 18], [0.5 + Math.sqrt(0.15), 5 / 18]];
  const speed = (seg, t) => Math.hypot(slope(seg.x, t), slope(seg.y, t), slope(seg.z, t));
  for (let i = 0; i < COUNT; i++) {
    for (let k = 0; k < SUB; k++) {
      let len = 0;
      for (const [g, w] of gauss) len += w * speed(segments[i], (k + g) / SUB);
      cum[i * SUB + k + 1] = cum[i * SUB + k] + len / SUB;
    }
  }
  const length = cum[COUNT * SUB];
  const pointS = POINTS.map((_, i) => cum[i * SUB]);

  const N = Math.round(length / 0.5);
  const ds = length / N;
  const X = new Float64Array(N + 1), Y = new Float64Array(N + 1), Z = new Float64Array(N + 1);
  const TX = new Float64Array(N + 1), TY = new Float64Array(N + 1), TZ = new Float64Array(N + 1);
  const HX = new Float64Array(N + 1), HZ = new Float64Array(N + 1); // unit plan heading
  const K = new Float64Array(N + 1);                                 // plan curvature, + = left turn
  const rawWidth = new Float64Array(N), rawBank = new Float64Array(N);

  const widthAt = periodicPchip(pointS, POINTS.map((p) => p.width), length);
  const bankAt = periodicPchip(pointS, POINTS.map((p) => (p.bank_deg * Math.PI) / 180), length);
  let cell = 0;
  for (let i = 0; i < N; i++) {
    const s = i * ds;
    while (cum[cell + 1] < s) cell++;
    const seg = segments[(cell / SUB) | 0];
    const t0 = (cell % SUB) / SUB;
    let t = t0 + (s - cum[cell]) / (cum[cell + 1] - cum[cell]) / SUB;
    // One Newton step on the residual arc length makes the table exact to micrometres.
    let len = 0;
    for (const [g, w] of gauss) len += w * speed(seg, t0 + (t - t0) * g);
    t += (s - cum[cell] - len * (t - t0)) / speed(seg, t);
    X[i] = value(seg.x, t); Y[i] = value(seg.y, t); Z[i] = value(seg.z, t);
    const dx = slope(seg.x, t), dy = slope(seg.y, t), dz = slope(seg.z, t);
    const v = Math.hypot(dx, dy, dz), h = Math.hypot(dx, dz);
    TX[i] = dx / v; TY[i] = dy / v; TZ[i] = dz / v;
    HX[i] = dx / h; HZ[i] = dz / h;
    const p = (cell / SUB) | 0;
    rawWidth[i] = widthAt(s, p);
    rawBank[i] = bankAt(s, p);
  }
  for (const a of [X, Y, Z, TX, TY, TZ, HX, HZ]) a[N] = a[0];

  const wrapTable = (src) => {
    const out = new Float64Array(N + 1);
    out.set(src);
    out[N] = src[0];
    return out;
  };
  const W = wrapTable(smoothLoop(rawWidth, 10 / ds));
  const B = wrapTable(smoothLoop(rawBank, 9 / ds).map(Math.tan)); // tan(bank), + = left edge higher
  const rawK = new Float64Array(N), DB = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = i + 1;
    // Turn rate towards the left vector (hz, -hx), per metre of plan distance.
    const c = Math.hypot(TX[i], TZ[i]);
    rawK[i] = ((HX[b] - HX[a]) * HZ[i] - (HZ[b] - HZ[a]) * HX[i]) / (2 * ds * c);
    DB[i] = (B[b] - B[a]) / (2 * ds);
  }
  DB[N] = DB[0];
  K.set(smoothLoop(rawK, 1.5));
  K[N] = K[0];

  const sections = SECTION_STARTS.map(([name, p]) => {
    const i = Math.floor(p), next = i + 1 < COUNT ? pointS[i + 1] : length;
    return { name, s0: pointS[i] + (next - pointS[i]) * (p - i), s1: length };
  });
  for (let i = 0; i + 1 < sections.length; i++) sections[i].s1 = sections[i + 1].s0;

  // Coarse map from the plan to the nearest table index, for lookups without a hint.
  const CELL = 8, MARGIN = 200, COARSE = Math.round(6 / ds);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < N; i++) {
    minX = Math.min(minX, X[i]); maxX = Math.max(maxX, X[i]);
    minZ = Math.min(minZ, Z[i]); maxZ = Math.max(maxZ, Z[i]);
  }
  minX -= MARGIN; minZ -= MARGIN; maxX += MARGIN; maxZ += MARGIN;
  const cols = Math.ceil((maxX - minX) / CELL), rows = Math.ceil((maxZ - minZ) / CELL);
  const nearest = new Int32Array(cols * rows);
  const all = Int32Array.from({ length: Math.ceil(N / COARSE) }, (_, i) => i * COARSE);
  const bruteForce = (x, z, among = all) => {
    let best = 0, bestD = Infinity;
    for (let k = 0; k < among.length; k++) {
      const i = among[k], dx = X[i] - x, dz = Z[i] - z, d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  };
  // Cells close together share their candidates: sift them once per block of cells.
  const BLOCK = 8, spread = (CELL * (BLOCK - 1)) / 2;
  for (let r0 = 0; r0 < rows; r0 += BLOCK) {
    for (let c0 = 0; c0 < cols; c0 += BLOCK) {
      const x = minX + (c0 + 0.5) * CELL + spread, z = minZ + (r0 + 0.5) * CELL + spread, i = bruteForce(x, z);
      const far = Math.hypot(X[i] - x, Z[i] - z) + 2 * spread * Math.SQRT2 + 0.01;
      const near = all.filter((k) => (X[k] - x) ** 2 + (Z[k] - z) ** 2 <= far * far);
      for (let r = r0; r < Math.min(rows, r0 + BLOCK); r++) {
        for (let c = c0; c < Math.min(cols, c0 + BLOCK); c++) {
          nearest[r * cols + c] = bruteForce(minX + (c + 0.5) * CELL, minZ + (r + 0.5) * CELL, near);
        }
      }
    }
  }
  const startIndex = (x, z) => {
    const c = Math.floor((x - minX) / CELL), r = Math.floor((z - minZ) / CELL);
    return c >= 0 && r >= 0 && c < cols && r < rows ? nearest[r * cols + c] : bruteForce(x, z);
  };

  const nearestEntry = (x, z) => {
    const c = startIndex(x, z);
    let best = c, bestD = Infinity;
    for (let k = -COARSE * 2; k <= COARSE * 2; k++) {
      const i = (c + k + N) % N, dx = X[i] - x, dz = Z[i] - z, d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  };

  // Result of the last plan projection. i, f index the tables; l is plan lateral, + = left.
  const loc = { s: 0, l: 0, i: 0, f: 0, hx: 1, hz: 0, y: 0, tb: 0, hw: 0 };

  // Plan projection. `from` is a starting arc length, or negative for the map lookup.
  function locate(x, z, from) {
    let u = from >= 0 ? mod(from, length) / ds : startIndex(x, z);
    let i = 0, f = 0, hx = 1, hz = 0, dx = 0, dz = 0, settled = false;
    for (let it = 0; it < 14; it++) {
      if (u < 0) u += N; else if (u >= N) u -= N;
      i = u | 0; f = u - i;
      if (i >= N) { i = 0; f = 0; }
      const j = i + 1, f2 = f * f, f3 = f2 * f;
      const h01 = 3 * f2 - 2 * f3, h00 = 1 - h01;
      const h10 = (f3 - 2 * f2 + f) * ds, h11 = (f3 - f2) * ds;
      dx = x - (h00 * X[i] + h10 * TX[i] + h01 * X[j] + h11 * TX[j]);
      dz = z - (h00 * Z[i] + h10 * TZ[i] + h01 * Z[j] + h11 * TZ[j]);
      hx = HX[i] + (HX[j] - HX[i]) * f;
      hz = HZ[i] + (HZ[j] - HZ[i]) * f;
      const along = dx * hx + dz * hz;
      if (along < 1e-6 && along > -1e-6) { settled = true; break; }
      if (it === 13) { settled = along < 1e-3 && along > -1e-3; break; }
      const l = dx * hz - dz * hx;
      const stretch = 1 - K[i] * l;
      let step = along / (ds * (stretch < 0.35 ? 0.35 : stretch));
      if (step > 60) step = 60; else if (step < -60) step = -60;
      u += step;
    }
    if (!settled) {
      // Beyond the centre of a bend the step can hunt: take the nearest table entry.
      const c = nearestEntry(x, z);
      i = c; f = 0;
      dx = x - X[i]; dz = z - Z[i]; hx = HX[i]; hz = HZ[i];
    }
    const n = 1 / Math.sqrt(hx * hx + hz * hz), j = i + 1;
    loc.i = i; loc.f = f; loc.s = (i + f) * ds;
    loc.hx = hx * n; loc.hz = hz * n;
    loc.l = (dx * hz - dz * hx) * n;
    if (!settled) loc.l = Math.sign(loc.l || 1) * Math.sqrt(dx * dx + dz * dz);
    const f2 = f * f, f3 = f2 * f, h01 = 3 * f2 - 2 * f3;
    loc.y = (1 - h01) * Y[i] + h01 * Y[j] + ds * ((f3 - 2 * f2 + f) * TY[i] + (f3 - f2) * TY[j]);
    loc.tb = B[i] + (B[j] - B[i]) * f;
    loc.hw = 0.5 * (W[i] + (W[j] - W[i]) * f);
    return loc;
  }

  // Unit surface normal of the ruled road surface at the last located point.
  function normalAt(at, out) {
    const { i, f, l, hx, hz, tb } = at, j = i + 1;
    const ty = TY[i] + (TY[j] - TY[i]) * f;
    const flat = Math.sqrt(1 - ty * ty);
    let stretch = 1 - (K[i] + (K[j] - K[i]) * f) * l;
    if (stretch < 0.2) stretch = 0.2;
    const gs = (ty + l * (DB[i] + (DB[j] - DB[i]) * f)) / (flat * stretch);
    const nx = -(gs * hx + tb * hz), nz = -(gs * hz - tb * hx);
    const inv = 1 / Math.sqrt(nx * nx + nz * nz + 1);
    out.x = nx * inv; out.y = inv; out.z = nz * inv;
    return out;
  }

  const lookup = (table, s) => {
    const u = mod(s, length) / ds, i = Math.min(u | 0, N - 1);
    return table[i] + (table[i + 1] - table[i]) * (u - i);
  };

  function sectionAt(s) {
    s = mod(s, length);
    for (let i = sections.length - 1; i > 0; i--) if (s >= sections[i].s0) return sections[i].name;
    return sections[0].name;
  }

  function sample(s, out = {}) {
    const u = mod(s, length) / ds, i = Math.min(u | 0, N - 1), f = u - i, j = i + 1;
    const f2 = f * f, f3 = f2 * f, h01 = 3 * f2 - 2 * f3, h00 = 1 - h01;
    const h10 = (f3 - 2 * f2 + f) * ds, h11 = (f3 - f2) * ds;
    out.pos ??= vector();
    out.tangent ??= vector();
    out.up ??= vector();
    out.right ??= vector();
    out.pos.set(
      h00 * X[i] + h10 * TX[i] + h01 * X[j] + h11 * TX[j],
      h00 * Y[i] + h10 * TY[i] + h01 * Y[j] + h11 * TY[j],
      h00 * Z[i] + h10 * TZ[i] + h01 * Z[j] + h11 * TZ[j],
    );
    const t = out.tangent.set(
      TX[i] + (TX[j] - TX[i]) * f, TY[i] + (TY[j] - TY[i]) * f, TZ[i] + (TZ[j] - TZ[i]) * f,
    ).normalize();
    const tb = B[i] + (B[j] - B[i]) * f;
    const inv = 1 / Math.hypot(t.x, t.z), lx = t.z * inv, lz = -t.x * inv;
    // up = tangent x left-on-surface, right = tangent x up
    out.up.set(t.y * lz - t.z * tb, t.z * lx - t.x * lz, t.x * tb - t.y * lx).normalize();
    const n = out.up;
    out.right.set(t.y * n.z - t.z * n.y, t.z * n.x - t.x * n.z, t.x * n.y - t.y * n.x);
    out.width = W[i] + (W[j] - W[i]) * f;
    out.bank = Math.atan(tb);
    out.curvature = K[i] + (K[j] - K[i]) * f;
    out.section = sectionAt(s);
    return out;
  }

  const projected = { s: 0, lateral: 0, distance: 0 };

  // s and lateral of the point dropped vertically onto the road surface. Without
  // an `out` the returned object is reused by the next call.
  function project(pos, hintS, out = projected) {
    const { x, z } = pos;
    let at;
    if (hintS >= 0 || hintS < 0) {
      at = locate(x, z, mod(hintS, length));
      // A stale hint settles on a far or folded branch: fall back to the map.
      const i = at.i, dx = x - X[i], dz = z - Z[i];
      if (dx * dx + dz * dz > 900 || 1 - K[i] * at.l < 0.3) at = locate(x, z, -1);
    } else {
      at = locate(x, z, -1);
    }
    // From the vertical cross-section to the frame square to the 3D tangent.
    const ty = TY[at.i] + (TY[at.i + 1] - TY[at.i]) * at.f;
    const along = at.l * at.tb * ty;
    out.s = mod(at.s + along / (1 - K[at.i] * at.l), length);
    const span = at.l * Math.sqrt(1 + at.tb * at.tb);
    out.lateral = Math.sign(at.l) * Math.sqrt(Math.max(0, span * span - along * along));
    out.distance = Number.isFinite(pos.y)
      ? Math.hypot(at.l, pos.y - at.y) : Math.abs(out.lateral);
    return out;
  }

  return {
    length,
    sample,
    project,
    sections,
    pointS,
    sectionAt,
    widthAt: (s) => lookup(W, s),
    curvatureAt: (s) => lookup(K, s),
    heightAt: (s) => lookup(Y, s),
    tanBankAt: (s) => lookup(B, s),
    // Internal to src/world: fast plan projection sharing one result object.
    locate,
    normalAt,
    ds,
    count: N,
    tables: { X, Y, Z, HX, HZ, TY, W, B, K },
    bounds: { minX, maxX, minZ, maxZ },
  };
}
