// What scooters, motorcycles and bicycles are put together from. x left, y up, nose to +z.
import { flipX, join, lathe } from './bake.mjs';
import { box, curve, ellipsoid, shape, smax, smin } from './sdf.mjs';

export const pair = (m) => join(m, flipX(m));
// Turns a closed piece the right way out.
export function outward(m) { const { P, T } = m; let v = 0; for (let t = 0; t < T.length; t += 3) { const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3]; v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); } if (v < 0) for (let t = 0; t < T.length; t += 3) { const a = T[t]; T[t] = T[t + 1]; T[t + 1] = a; } return m; }
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// A bent tube through the points; soft: how many steps between two points (0: straight pieces).
export function tube(points, r, sides = 8, soft = 0, closed = false) {
  let line = points;
  if (soft) { line = []; const n = points.length, at = (i) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]); for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < soft; k++) { const t = k / soft, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; line.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); } if (!closed) line.push(points[n - 1]); }
  const n = line.length, P = [], T = []; let u = null;
  for (let i = 0; i < n; i++) {
    const d = unit(sub(closed ? line[(i + 1) % n] : line[Math.min(n - 1, i + 1)], closed ? line[(i + n - 1) % n] : line[Math.max(0, i - 1)]));
    u = u ? unit(sub(u, d.map((x) => x * (u[0] * d[0] + u[1] * d[1] + u[2] * d[2])))) : unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); const v = cross(d, u), q = typeof r === 'function' ? r(i / (n - 1)) : r;
    for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2, c = Math.cos(a) * q, s = Math.sin(a) * q; P.push(line[i][0] + u[0] * c + v[0] * s, line[i][1] + u[1] * c + v[1] * s, line[i][2] + u[2] * c + v[2] * s); }
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = ((i + 1) % n) * sides + k, d = ((i + 1) % n) * sides + ((k + 1) % sides); T.push(a, b, d, a, d, c); }
  if (!closed) for (let k = 1; k + 1 < sides; k++) { T.push(0, k + 1, k); const o = (n - 1) * sides; T.push(o, o + k, o + k + 1); }
  return outward({ P: Float64Array.from(P), T: Uint32Array.from(T) });
}
// Several tubes of one material. Each: [points, r, { soft, sides, both, far }]; far: also in the plain versions.
export function tubes(name, cls, list, more = {}) {
  const make = (v) => join(...list.filter((o) => v === 'near' || o[2]?.far).map(([p, r, o = {}]) => { const m = v === 'near' ? tube(p, r, o.sides ?? 8, o.soft ?? 0, o.closed) : tube(p, typeof r === 'number' ? r * 1.15 : r, 3, o.soft ? 1 : 0, o.closed); return o.both ? pair(m) : m; }));
  const some = list.some((o) => o[2]?.far) ? 1 : 0;
  return { name, cls, near: 1, far: some, least: list.some((o) => o[2]?.far === 2) ? 1 : 0, crease: 70, mesh: (v) => (v === 'least' ? join(...list.filter((o) => o[2]?.far === 2).map(([p, r, o]) => { const m = tube([p[0], ...(p.length > 3 ? [p[Math.floor(p.length / 2)]] : []), p[p.length - 1]], typeof r === 'number' ? r * 1.3 : r, 3); return o.both ? pair(m) : m; })) : make(v)), ...more };
}
// Turned about an axis along z instead of along x: headlamps, instruments. profile [[radius, z], ...]
export function round(profile, x, y, sides = 20) { const m = lathe(profile, 0, 0, sides); for (let i = 0; i < m.P.length; i += 3) { const [a, b, c] = [m.P[i], m.P[i + 1], m.P[i + 2]]; m.P[i] = x + c; m.P[i + 1] = y + b; m.P[i + 2] = a; } for (let i = 0; i < m.T.length; i += 3) { const a = m.T[i]; m.T[i] = m.T[i + 1]; m.T[i + 1] = a; } return m; }

// Wheel in the middle of the vehicle. style: 'spokes' (wire), 'disc', or 'cast' with that many arms.
export function wheel({ r, w, z, y = r, rim = r - w * 1.5, style = 'cast', arms = 5, hub = 0.035, hubWide = 0.04, colour = 'engine', disc = 0, discs = [1], wires = 28, tread = 26, far = 10 }) {
  const parts = [], c = w * 0.94, tyre = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 1.24 - 0.12 * Math.PI; tyre.push([r - w * 1.02 + Math.sin(a) * w * 1.02, -Math.cos(a) * w]); }
  const lo = [[rim, -c * 0.8], [r * 0.985, -c * 0.6], [r * 0.985, c * 0.6], [rim, c * 0.8]];
  parts.push({ name: 'tyre', cls: 'tyre', near: 1, far: 1, least: 1, crease: 50, mesh: (v) => lathe(v === 'near' ? tyre : lo, y, z, v === 'near' ? tread : v === 'far' ? far : 7) });
  const q = rim + w * 0.1, edge = w * 0.72; parts.push({ name: 'rim', cls: style === 'spokes' ? 'chrome' : colour, near: 1, far: 0, crease: 40, mesh: () => join(lathe([[q, -edge], [q + 0.004, -edge * 0.9], [q - 0.004, -edge * 0.8], [q - 0.012, -edge * 0.35], [q - 0.012, edge * 0.35], [q - 0.004, edge * 0.8], [q + 0.004, edge * 0.9], [q, edge]].reverse(), y, z, tread)) });
  parts.push({ name: 'hub', cls: colour, near: 1, far: 0, crease: 40, mesh: () => lathe([[0, -hubWide - 0.012], [hub * 0.5, -hubWide - 0.01], [hub * 0.7, -hubWide], [hub, -hubWide * 0.8], [hub, hubWide * 0.8], [hub * 0.7, hubWide], [hub * 0.5, hubWide + 0.01], [0, hubWide + 0.012]], y, z, 14) });
  if (style === 'spokes') parts.push({ name: 'wires', cls: 'chrome', near: 1, far: 0, mesh: () => join(...Array.from({ length: wires }, (_, i) => { const s = i % 2 ? 1 : -1, a = (i / wires) * Math.PI * 2, b = a + (i % 4 < 2 ? 0.5 : -0.5), at = (k, R, x) => [x, y + Math.sin(k) * R, z + Math.cos(k) * R]; return tube([at(b, hub * 0.8, s * hubWide * 0.7), at(a, q - 0.006, 0)], 0.0016, 3); })) });
  if (style === 'disc' || style === 'cast') {
    const n = style === 'cast' ? arms : 0, f = (x, b, d) => { const u = d - z, v = b - y, R = Math.hypot(u, v); let e = 9; if (n) { const k = (Math.PI * 2) / n, a = Math.atan2(v, u), t = a - Math.round(a / k) * k; e = Math.max(Math.abs(Math.sin(t) * R) - (0.012 + 0.008 * (R / rim)), R - q, 0.02 - R); } else e = R - q; return smax(e, Math.abs(x) - w * 0.42 * (1 - 0.4 * (R / rim)), 0.008); };
    parts.push({ name: 'arms', cls: colour, near: n ? 420 : 160, far: 0, cell: 0.007, box: [0, y - rim - 0.01, z - rim - 0.01, w + 0.02, y + rim + 0.01, z + rim + 0.01], f, limit: [0.004, 1] });
  }
  parts.push({ name: 'plain hub', cls: style === 'spokes' ? 'under' : colour, near: 0, far: 1, least: style === 'spokes' ? 0 : 1, mesh: (v) => (style === 'spokes' ? tube([[-hubWide, y, z], [hubWide, y, z]], hub, 4) : join(lathe([[rim, w * 0.5], [0, w * 0.5]], y, z, v === 'far' ? far : 7), flipX(lathe([[rim, w * 0.5], [0, w * 0.5]], y, z, v === 'far' ? far : 7)))) });
  if (disc) for (const s of discs) parts.push({ name: 'brake disc', cls: 'steel', near: 1, far: 0, mesh: () => { const m = lathe([[disc * 0.62, -0.0025], [disc, -0.0025], [disc, 0.0025], [disc * 0.62, 0.0025], [disc * 0.62, -0.0025]], y, z, 24, w + 0.018); return s < 0 ? flipX(m) : m; } });
  return parts;
}
// Mudguard: a channel round the wheel between two directions (radians, 0 ahead, up counts positive).
export function guard({ name = 'mudguard', r, w, z, y = r, gap = 0.03, thick = 0.004, from, to, cls = 'paint', round = 0.02, deep = 0.045, steps = 26, far = 8 }) {
  const R = r + gap, arc = (x, q, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 0.5; return [x - round + round * Math.cos(a), q - round + round * Math.sin(a)]; });
  const half = (o, n) => { const c = arc(w - o, R - o, n); return [[w - o, R - deep], ...c, [0, R - o * 1.0]]; }, whole = (o, n) => { const h = half(o, n); return [...h, ...h.slice(0, -1).reverse().map(([x, q]) => [-x, q])]; };
  const sweep = (line, n, inside) => { const P = [], T = [], m = line.length; for (let i = 0; i <= n; i++) { const a = from + ((to - from) * i) / n, pinch = i === 0 || i === n ? 0.012 : 0; for (const [x, q] of line) P.push(x * (1 - pinch * 6), y + Math.sin(a) * q, z + Math.cos(a) * q); } for (let i = 0; i < n; i++) for (let j = 0; j + 1 < m; j++) { const e = i * m + j, f = e + 1, g = e + m, h = g + 1; if (inside) T.push(e, g, h, e, h, f); else T.push(e, h, g, e, f, h); } return { P: Float64Array.from(P), T: Uint32Array.from(T) }; };
  const ends = (n) => { const o = whole(0, 3), i = whole(thick, 3), P = [], T = []; for (const [a, s] of [[from, 1], [to, -1]]) { const base = P.length / 3, m = o.length; for (const l of [o, i]) for (const [x, q] of l) P.push(x * 0.928, y + Math.sin(a) * q, z + Math.cos(a) * q); for (let j = 0; j + 1 < m; j++) { const e = base + j, f = e + 1, g = e + m, h = g + 1; if (s < 0) T.push(e, h, f, e, g, h); else T.push(e, f, h, e, h, g); } } void n; return { P: Float64Array.from(P), T: Uint32Array.from(T) }; };
  return { name, cls, near: 1, far: far ? 1 : 0, crease: 44, mesh: (v) => (v === 'near' ? join(sweep(whole(0, 3), steps, false), sweep(whole(thick, 3), steps, true), ends()) : sweep([[w, R - deep], [w * 0.8, R], [-w * 0.8, R], [-w, R - deep]], v === 'far' ? far : 4, false)) };
}
// A body from its side view (z, y), its half width along z, and how the width changes with height.
export function hull(side, plan, tall, k = 0.04, squash = 1) { const s = shape(side, 0.004, 0.2), p = curve(plan), t = tall ? curve(tall) : () => 1; return (x, y, z) => smax(s(z, y), (Math.abs(x) - p(z) * t(y)) * squash, k); }
export function mirrorsOn({ foot, head, w = 0.055, h = 0.038, disc = false }) {
  const [x, y, z] = head, f = disc ? (a, b, c) => smax(Math.hypot(a - x, b - y) - w, Math.abs(c - z) - 0.013, 0.014) : box(x, y, z, w, h, 0.014, 0.013);
  const P = [], T = [], n = 12; P.push(x, y, z - 0.0145); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = disc ? 1 : 1 / Math.max(Math.abs(c) ** 4 + Math.abs(s) ** 4, 1e-6) ** 0.25; P.push(x + c * w * 0.84 * q, y + s * (disc ? w : h) * 0.84 * q, z - 0.0145); } for (let i = 0; i < n; i++) T.push(0, 1 + ((i + 1) % n), 1 + i);
  const glass = { P: Float64Array.from(P), T: Uint32Array.from(T) };
  return [{ name: 'mirror', cls: 'trim', near: 130, far: 8, cell: 0.006, box: [x - w - 0.02, y - w - 0.02, z - 0.03, x + w + 0.02, y + w + 0.02, z + 0.03], f }, tubes('mirror stems', 'accent', [[[foot, [(foot[0] + x) / 2 + 0.01, foot[1] + (y - foot[1]) * 0.55, foot[2]], [x, y - h * 0.6, z + 0.004]], 0.0055, { soft: 4, both: true, sides: 6 }]]), { name: 'mirror glass', cls: 'mirror', near: 1, far: 0, mesh: () => pair(glass) }];
}
export function lampRound({ x = 0, y, z, r, deep = 0.09, shell = 'accent' }) {
  return [
    { name: 'headlamp', cls: shell, near: 1, far: 1, least: 1, crease: 50, mesh: (v) => round([[0, z - deep], [r * 0.55, z - deep * 0.9], [r * 0.9, z - deep * 0.5], [r, z - 0.012]], x, y, v === 'near' ? 20 : 6) },
    { name: 'headlamp ring', cls: 'chrome', near: 1, far: 0, crease: 50, mesh: () => round([[r, z - 0.014], [r * 1.05, z - 0.006], [r * 1.03, z + 0.004], [r * 0.95, z + 0.004]], x, y, 20) },
    { name: 'headlamp bowl', cls: 'reflector', near: 1, far: 1, least: 1, crease: 60, mesh: (v) => (v === 'near' ? round([[r * 0.96, z], [r * 0.8, z - 0.022], [r * 0.4, z - 0.034], [0, z - 0.038]], x, y, 20) : round([[r, z - 0.012], [0, z + 0.004]], x, y, 6)) },
    { name: 'headlamp glass', cls: 'lens', near: 1, far: 0, crease: 60, mesh: () => round([[r * 0.96, z + 0.003], [r * 0.6, z + 0.011], [0, z + 0.015]], x, y, 16) },
  ];
}
export function winkers(list) { return { name: 'winkers', cls: 'amber', near: 90 * list.length, far: 0, cell: 0.006, box: [Math.min(...list.map((p) => p[0])) - 0.05, Math.min(...list.map((p) => p[1])) - 0.04, Math.min(...list.map((p) => p[2])) - 0.04, Math.max(...list.map((p) => p[0])) + 0.05, Math.max(...list.map((p) => p[1])) + 0.04, Math.max(...list.map((p) => p[2])) + 0.04], f: (x, y, z) => { let d = 9; for (const [a, b, c, u = 0.03, v = 0.021, w = 0.022] of list) d = Math.min(d, ellipsoid(a, b, c, u, v, w)(x, y, z)); return d; } }; }
export function numberPlate({ y, z, w = 0.1, h = 0.055, tilt = 0.25 }) {
  const c = Math.cos(tilt), s = Math.sin(tilt), at = (u, v, o) => [-u * w, y + v * h * c, z - v * h * s - o], quad = (k, o) => ({ P: Float64Array.from([[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([u, v]) => at(u * k, v * k, o))), T: Uint32Array.from(o < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) });
  return [{ name: 'plate', cls: 'plate', near: 1, far: 1, least: 0, mesh: () => quad(1, 0), map: (p) => [-p[0] / (2 * w) + 0.5, (p[1] - y) / (2 * h * c) + 0.5] }, { name: 'plate back', cls: 'steel', near: 1, far: 0, mesh: () => quad(1.03, -0.003) }];
}
// Turns points about an axis through a: the front of a bike with its bars turned, or the whole of it leaning.
export function spin(a, axis, angle) {
  const [x, y, z] = unit(axis), c = Math.cos(angle), s = Math.sin(angle), t = 1 - c, M = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  const go = ([u, v, w]) => [M[0] * u + M[1] * v + M[2] * w, M[3] * u + M[4] * v + M[5] * w, M[6] * u + M[7] * v + M[8] * w];
  return { point: (p) => go(sub(p, a)).map((q, i) => q + a[i]), way: go };
}
// Parts that turn with the bars, and how far; lean: how far the whole stands over to its left.
export function posed(fixed, steered, { head, foot, turn = 0.35, lean = 0 }) {
  const st = spin(head, sub(head, foot), turn), ln = spin([0, 0, 0], [0, 0, 1], -lean);
  for (const p of steered) p.steered = true;
  return { parts: [...fixed, ...steered], pose: (part, p, n) => { if (part.steered) { p = st.point(p); n = st.way(n); } if (lean) { p = ln.point(p); n = ln.way(n); } return [p, n]; } };
}
void smin;
