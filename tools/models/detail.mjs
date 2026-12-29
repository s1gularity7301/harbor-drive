// What is too fine for triangles: gaps between panels, beads, slots, dust. Drawn in metres
// into one picture per model: the side (z, y) on top, below it the halves seen from above
// (z, |x|), from the front (y, |x|) and from behind (y, |x|).
// Pixels: slope in both picture directions, how open the place is, dust.
import { clamp, outline, step } from './sdf.mjs';

export const WIDE = 1024, HIGH = 1024;
export function pictureOf({ z0, z1, y1 = 1.9, x1 = 0.9 }) {
  const s = (WIDE - 16) / (z1 - z0), rows = { side: [8, 8], top: [8, 16 + y1 * s], front: [8, 24 + (y1 + x1) * s], rear: [WIDE / 2 + 4, 24 + (y1 + x1) * s] };
  if (rows.front[1] + x1 * s > HIGH) throw new Error('the picture is too small');
  const k = Math.min(s, (WIDE / 2 - 12) / y1); // lengths of the front and rear views may be squeezed a little
  const px = { side: (p) => [rows.side[0] + (p[2] - z0) * s, rows.side[1] + p[1] * s], top: (p) => [rows.top[0] + (p[2] - z0) * s, rows.top[1] + p[0] * s], front: (p) => [rows.front[0] + p[1] * k, rows.front[1] + p[0] * s], rear: (p) => [rows.rear[0] + p[1] * k, rows.rear[1] + p[0] * s] };
  const views = Object.fromEntries(Object.entries(px).map(([k, f]) => [k, (p) => { const [u, v] = f([Math.abs(p[0]), p[1], p[2]]); return [u / WIDE, v / HIGH]; }]));
  return { s, px, views };
}

const noise = (() => { const h = (i, j) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); }; return (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; }; })();

// strokes: { view, points (first, second coordinate of the view as [z, y], [z, x] or [y, x]), width, depth
//   (m, negative stands out), closed, fill (the whole inside, not the line), dark 0..1 }
// dust(view, a, b) => 0..1
export function draw(frame, strokes, dust) {
  const { px, s } = frame, H = new Float32Array(WIDE * HIGH), open = new Float32Array(WIDE * HIGH).fill(1), out = new Uint8Array(WIDE * HIGH * 4);
  const place = { side: ([z, y]) => px.side([0, y, z]), top: ([z, x]) => px.top([x, 0, z]), front: ([y, x]) => px.front([x, y, 0]), rear: ([y, x]) => px.rear([x, y, 0]) };
  for (const o of strokes) {
    const { view, width = 0.007, depth = 0.005, closed = false, fill = false, dark = 0.85 } = o;
    let line = closed || fill ? outline(o.points, 0.01) : bend(o.points); line = line.map(place[view]); if (closed || fill) line.push(line[0]);
    const w = (width * s) / 2, soft = o.soft ? o.soft * s : 0.9, reach = w + soft + 1, xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
    for (let j = Math.max(1, Math.floor(Math.min(...ys) - reach)); j <= Math.min(HIGH - 2, Math.ceil(Math.max(...ys) + reach)); j++) for (let i = Math.max(1, Math.floor(Math.min(...xs) - reach)); i <= Math.min(WIDE - 2, Math.ceil(Math.max(...xs) + reach)); i++) {
      let d = Infinity, inside = false;
      for (let k = 0; k + 1 < line.length; k++) { const [ax, ay] = line[k], [bx, by] = line[k + 1], ex = bx - ax, ey = by - ay, t = clamp(((i - ax) * ex + (j - ay) * ey) / (ex * ex + ey * ey || 1), 0, 1), dx = i - ax - ex * t, dy = j - ay - ey * t, q = dx * dx + dy * dy; if (q < d) d = q; if (fill && ay > j !== by > j && i < ((bx - ax) * (j - ay)) / (by - ay) + ax) inside = !inside; }
      d = Math.sqrt(d); const c = fill ? step(soft, -soft, inside ? -d : d) : step(w + soft, w - soft, d); if (c <= 0) continue;
      const at = j * WIDE + i; H[at] -= depth * c; if (depth > 0) open[at] = Math.min(open[at], 1 - dark * c); else if (o.dark) open[at] = Math.min(open[at], 1 - o.dark * c);
    }
  }
  const back = (i, j) => { // which view a pixel belongs to and where on the car it lies
    const a = px.side([0, 0, 0]), t = px.top([0, 0, 0]), f = px.front([0, 0, 0]), r = px.rear([0, 0, 0]), ky = px.front([0, 1, 0])[0] - f[0];
    if (j < t[1] - 4) return ['side', (i - a[0]) / s, (j - a[1]) / s]; if (j < f[1] - 4) return ['top', (i - t[0]) / s, (j - t[1]) / s];
    return i < WIDE / 2 ? ['front', (i - f[0]) / ky, (j - f[1]) / s] : ['rear', (i - r[0]) / ky, (j - r[1]) / s];
  };
  for (let j = 0; j < HIGH; j++) for (let i = 0; i < WIDE; i++) {
    const at = j * WIDE + i, edge = i < 1 || j < 1 || i > WIDE - 2 || j > HIGH - 2, gx = edge ? 0 : ((H[at + 1] - H[at - 1]) * s) / 2, gy = edge ? 0 : ((H[at + WIDE] - H[at - WIDE]) * s) / 2, l = 1 / Math.hypot(gx, gy, 1);
    out[at * 4] = Math.round(127.5 - 127.5 * gx * l); out[at * 4 + 1] = Math.round(127.5 - 127.5 * gy * l); out[at * 4 + 2] = Math.round(255 * open[at]);
    out[at * 4 + 3] = dust ? Math.round(clamp(dust(...back(i, j)), 0, 1) * 31) * 8 : 0;
  }
  out[3] = out[7] = 0; out[0] = out[1] = 128; out[2] = 255; // the corner where everything without a picture looks
  return out;
}
// An open line whose corners may be rounded: [a, b, radius].
function bend(points) {
  const out = [points[0]];
  for (let i = 1; i + 1 < points.length; i++) {
    const p = points[i - 1], c = points[i], q = points[i + 1], r = c[2] || 0; if (!r) { out.push(c); continue; }
    const lp = Math.hypot(p[0] - c[0], p[1] - c[1]), lq = Math.hypot(q[0] - c[0], q[1] - c[1]), a = Math.min(r / lp, 0.5), b = Math.min(r / lq, 0.5), A = [c[0] + (p[0] - c[0]) * a, c[1] + (p[1] - c[1]) * a], B = [c[0] + (q[0] - c[0]) * b, c[1] + (q[1] - c[1]) * b];
    for (let k = 0; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push([u * u * A[0] + 2 * u * t * c[0] + t * t * B[0], u * u * A[1] + 2 * u * t * c[1] + t * t * B[1]]); }
  }
  out.push(points[points.length - 1]); return out;
}
// Road dust low down and behind the wheels, rain streaks from the edges above.
export const roadDust = ({ sill = 0.2, top = 0.75, wheels = [], amount = 1 }) => (view, a, b) => {
  const y = view === 'side' ? b : view === 'top' ? 9 : a, along = view === 'side' ? a : b * 3;
  if (view === 'top') return amount * (0.05 + 0.16 * noise(a * 5, b * 5) * noise(a * 23 + 7, b * 23));
  let d = 0.62 * step(top, sill, y + (noise(along * 7, y * 7) - 0.5) * 0.18) ** 1.9;
  if (view === 'side') for (const z of wheels) { const r = Math.hypot(a - z + 0.12, y - 0.3); d += 0.34 * step(0.60, 0.34, r) * (0.6 + 0.4 * noise(a * 12, y * 12)); }
  const streak = noise(along * 42, y * 1.6 + 3) * noise(along * 11 + 5, 2); d += 0.13 * step(0.45, 0.85, streak) * step(0.2, 0.6, y) + 0.04;
  return amount * d;
};
// Short ways to write strokes down.
export const on = Object.fromEntries(['side', 'top', 'front', 'rear'].map((view) => [view, (points, o) => ({ view, points, ...o })]));
export const rect = (a, b, c, d, r = 0.02) => [[a, b, r], [c, b, r], [c, d, r], [a, d, r]];
export const pit = (view, a, b, c, d, { r = 0.02, ...o } = {}) => ({ view, points: rect(a, b, c, d, r), fill: true, depth: 0.008, soft: 0.008, dark: 0.4, ...o });
export const bead = (view, a, b, c, d, { r = 0.02, ...o } = {}) => ({ view, points: rect(a, b, c, d, r), fill: true, depth: -0.006, soft: 0.005, ...(o.depth > 0 ? { dark: 0.12 } : {}), ...o });
