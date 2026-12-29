// Solid shapes as signed distances: negative inside, metres. x left of the vehicle, y up, +z ahead.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Union, cut and overlap; k is about how wide the rounding between the two is.
export const smin = (a, b, k) => { if (!(k > 0)) return a < b ? a : b; const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);

// A closed outline of corners [x, y, radius, bulge]: the corner is rounded, and the edge that
// leaves it swells outwards by `bulge` metres in its middle.
export function outline(points, fine = 0.02) {
  const n = points.length, out = [];
  let turn = 0;
  for (let i = 0; i < n; i++) { const a = points[i], b = points[(i + 1) % n]; turn += a[0] * b[1] - b[0] * a[1]; }
  const side = turn > 0 ? 1 : -1; // the outside lies to the right of a counter-clockwise edge
  const edges = points.map((a, i) => {
    const b = points[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-9, bulge = a[3] || 0;
    const at = (t) => { const s = 4 * t * (1 - t) * bulge * side; return [a[0] + dx * t + (dy / l) * s, a[1] + dy * t - (dx / l) * s]; };
    return { at, l };
  });
  for (let i = 0; i < n; i++) {
    const before = edges[(i + n - 1) % n], after = edges[i], r = points[i][2] || 0;
    const ta = r ? Math.min(0.49, cut(before, after, r) / before.l) : 0, tb = r ? Math.min(0.49, cut(before, after, r) / after.l) : 0;
    before.end = 1 - ta; after.start = tb;
  }
  function cut(p, q, r) { // distance from the corner to where the rounding begins
    const a = p.at(0.9), c = p.at(1), b = q.at(0.1), ux = a[0] - c[0], uy = a[1] - c[1], vx = b[0] - c[0], vy = b[1] - c[1];
    const angle = Math.acos(clamp((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1), -1, 1));
    return r / Math.max(0.15, Math.tan(angle / 2));
  }
  for (let i = 0; i < n; i++) {
    const e = edges[i], next = edges[(i + 1) % n], bend = Math.abs(points[i][3] || 0) > 1e-6, k = bend ? Math.max(6, Math.ceil(e.l / fine)) : 1;
    for (let j = 0; j <= k; j++) out.push(e.at(mix(e.start, e.end, j / k)));
    if (points[(i + 1) % n][2]) {
      const p = e.at(e.end), c = points[(i + 1) % n], q = next.at(next.start);
      // A conic close to a circle.
      const ax = p[0] - c[0], ay = p[1] - c[1], bx = q[0] - c[0], by = q[1] - c[1], w = Math.sqrt(clamp((1 - (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1)) / 2, 0.02, 1));
      for (let j = 1; j < 14; j++) { const t = j / 14, u = 1 - t, d = u * u + 2 * w * u * t + t * t; out.push([(u * u * p[0] + 2 * w * u * t * c[0] + t * t * q[0]) / d, (u * u * p[1] + 2 * w * u * t * c[1] + t * t * q[1]) / d]); }
    }
  }
  return out.filter((p, i) => { const q = out[(i + 1) % out.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
}
export function polygon(points) {
  const n = points.length;
  return (x, y) => {
    let best = Infinity, inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay] = points[j], [bx, by] = points[i], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), dx = wx - ex * t, dy = wy - ey * t;
      best = Math.min(best, dx * dx + dy * dy);
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
  };
}
// The same, looked up in a table: outlines have hundreds of edges.
export function shape(points, grid = 0.006, margin = 0.35) {
  const line = outline(points), exact = polygon(line);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of line) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 -= margin; y0 -= margin;
  const w = Math.ceil((x1 + margin - x0) / grid) + 2, h = Math.ceil((y1 + margin - y0) / grid) + 2, table = new Float32Array(w * h).fill(NaN);
  const at = (i, j) => { const k = j * w + i; let v = table[k]; if (v !== v) table[k] = v = exact(x0 + i * grid, y0 + j * grid); return v; };
  const fn = (x, y) => {
    let u = (x - x0) / grid, v = (y - y0) / grid;
    if (!(u >= 0 && v >= 0 && u < w - 1 && v < h - 1)) { // beyond the table: as far as its rim and on from there
      const p = clamp(u, 0, w - 1.001), q = clamp(v, 0, h - 1.001);
      return fn(x0 + p * grid, y0 + q * grid) + Math.hypot(u - p, v - q) * grid * 0.7;
    }
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
  fn.line = line; fn.box = [x0 + margin, y0 + margin, x1, y1];
  return fn;
}
// A curve y(x) through points, smooth and without overshoot.
export function curve(points) {
  const n = points.length, m = [];
  for (let i = 0; i < n; i++) {
    const a = i ? (points[i][1] - points[i - 1][1]) / (points[i][0] - points[i - 1][0]) : null, b = i < n - 1 ? (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]) : null;
    m.push(a === null ? b : b === null ? a : a * b <= 0 ? 0 : (2 * a * b) / (a + b));
  }
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[n - 1][0]) return points[n - 1][1];
    let i = 0; while (x > points[i + 1][0]) i++;
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], d = x1 - x0, t = (x - x0) / d, u = 1 - t;
    return y0 * u * u * (1 + 2 * t) + y1 * t * t * (3 - 2 * t) + d * t * u * (m[i] * u - m[i + 1] * t);
  };
}

export const box = (cx, cy, cz, hx, hy, hz, r = 0) => (x, y, z) => {
  const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
};
export const ellipsoid = (cx, cy, cz, a, b, c) => (x, y, z) => {
  const px = (x - cx) / a, py = (y - cy) / b, pz = (z - cz) / c, k = Math.hypot(px, py, pz), g = Math.hypot(px / a, py / b, pz / c);
  return g < 1e-9 ? -Math.min(a, b, c) : (k * (k - 1)) / g;
};
// Bar with round ends from a to b, thickness from ra to rb.
export const rod = (a, b, ra, rb = ra) => {
  const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], l = ex * ex + ey * ey + ez * ez;
  return (x, y, z) => { const wx = x - a[0], wy = y - a[1], wz = z - a[2], t = clamp((wx * ex + wy * ey + wz * ez) / l, 0, 1); return Math.hypot(wx - ex * t, wy - ey * t, wz - ez * t) - mix(ra, rb, t); };
};
// Tube along a bent line of points, its corners rounded off by the smooth union.
export const pipe = (points, r, k = 0) => { const rods = points.slice(1).map((p, i) => rod(points[i], p, r)); return (x, y, z) => { let d = rods[0](x, y, z); for (let i = 1; i < rods.length; i++) d = smin(d, rods[i](x, y, z), k); return d; }; };
// Cylinder across the vehicle: axis along x, from x0 to x1.
export const drum = (cy, cz, r, x0, x1, round = 0) => (x, y, z) => {
  const a = Math.hypot(y - cy, z - cz) - r + round, b = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + round;
  return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - round;
};
export const union = (...parts) => (x, y, z) => { let d = Infinity; for (const p of parts) { const v = p(x, y, z); if (v < d) d = v; } return d; };
export const blend = (k, ...parts) => (x, y, z) => { let d = parts[0](x, y, z); for (let i = 1; i < parts.length; i++) d = smin(d, parts[i](x, y, z), k); return d; };
export const cut = (a, b, k = 0) => (x, y, z) => smax(a(x, y, z), -b(x, y, z), k);
export const both = (a, b, k = 0) => (x, y, z) => smax(a(x, y, z), b(x, y, z), k);
export const grow = (a, r) => (x, y, z) => a(x, y, z) - r;
export const mirror = (a) => (x, y, z) => a(Math.abs(x), y, z);
export const move = (a, dx, dy, dz) => (x, y, z) => a(x - dx, y - dy, z - dz);
// Turned about an axis through c: 'x' tips the nose up for positive angles, 'y' turns it to the left.
export const turn = (a, axis, angle, c = [0, 0, 0]) => {
  const k = Math.cos(angle), s = Math.sin(angle), [cx, cy, cz] = c;
  if (axis === 'x') return (x, y, z) => { const q = y - cy, w = z - cz; return a(x, cy + q * k - w * s, cz + q * s + w * k); };
  if (axis === 'y') return (x, y, z) => { const q = x - cx, w = z - cz; return a(cx + q * k - w * s, y, cz + q * s + w * k); };
  return (x, y, z) => { const q = x - cx, w = y - cy; return a(cx + q * k + w * s, cy - q * s + w * k, z); };
};
// Prisms of a 2D shape: seen from the side (z, y), from the front (x, y), from above (x, z).
export const sideways = (s) => (x, y, z) => s(z, y);
export const lengthways = (s) => (x, y) => s(Math.abs(x), y);
export const upright = (s) => (x, y, z) => s(Math.abs(x), z);
