// Shapes with broken edges for things seen from close by. A real edge is never sharp:
// a few millimetres of bevel, shaded smoothly from one face into the next, catch the
// light and make a box look like sheet metal or moulded plastic.
import { S } from '../town/mesher.js';

const SIDES = [[0, 1, S.right], [0, -1, S.left], [1, 1, S.top], [1, -1, S.bottom], [2, 1, S.front], [2, -1, S.back]];

// The corners and triangles of a bevelled box without the sides in `skip`: four corners to a
// face, then the strips between two faces and the little triangles where three meet. Worked
// out once for each choice of sides, as the town has tens of thousands of these.
const PLANS = [];
function plan(skip) {
  const corners = [], tris = [], at = {}, missing = (axis, s) => skip & SIDES.find((q) => q[0] === axis && q[1] === s)[2];
  const corner = (axis, s, signs) => at[`${axis}${s}${signs.join()}`], quad = (a, b, c, d) => tris.push(a, b, c, a, c, d);
  for (const [axis, s, bit] of SIDES) {
    if (skip & bit) continue;
    const [b, c] = [0, 1, 2].filter((q) => q !== axis), around = [];
    for (const [sb, sc] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const signs = [0, 0, 0], n = [0, 0, 0], inset = [0, 0, 0];
      signs[axis] = n[axis] = s; signs[b] = sb; signs[c] = sc;
      inset[b] = missing(b, sb) ? 0 : -sb; inset[c] = missing(c, sc) ? 0 : -sc;
      at[`${axis}${s}${signs.join()}`] = corners.length; around.push(corners.length);
      corners.push({ axis, s, n, inset, high: signs.map((q) => q > 0), low: axis !== 1 && signs[1] < 0 });
    }
    // Corners go round from (b, c): seen from outside that is counter-clockwise for x and z, not for y.
    if ((s > 0) !== (axis === 1)) quad(...around); else quad(...around.slice().reverse());
  }
  for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
    if (missing(a, sa) || missing(b, sb)) continue;
    const c = 3 - a - b, p = [0, 0, 0], q = [0, 0, 0]; p[a] = q[a] = sa; p[b] = q[b] = sb; p[c] = -1; q[c] = 1;
    const ring = [corner(a, sa, p), corner(b, sb, p), corner(b, sb, q), corner(a, sa, q)];
    if ((sa * sb > 0) === (c !== 1)) quad(...ring); else quad(...ring.reverse());
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    if (missing(0, sx) || missing(1, sy) || missing(2, sz)) continue;
    const signs = [sx, sy, sz], t = [0, 1, 2].map((axis) => corner(axis, signs[axis], signs));
    if (sx * sy * sz > 0) tris.push(t[0], t[1], t[2]); else tris.push(t[0], t[2], t[1]);
  }
  return { corners, tris };
}

// Box whose edges are bevelled by r. Costs no more corners than a plain box. `turn` lays
// the grain of wood along the longest horizontal side instead of upright.
export function soft(m, x0, y0, z0, x1, y1, z1, r = 0.01, { skip = 0, turn = false } = {}) {
  if (m.plain || (m.thrift && r < 0.0085 && !turn)) { m.box(x0, y0, z0, x1, y1, z1, skip); return; }
  const { corners, tris } = (PLANS[skip] ??= plan(skip)), first = m.count, along = x1 - x0 > z1 - z0;
  for (let i = 0; i < corners.length; i++) {
    const { axis, s, n, inset, high, low } = corners[i];
    const x = (high[0] ? x1 : x0) + inset[0] * r, y = (high[1] ? y1 : y0) + inset[1] * r, z = (high[2] ? z1 : z0) + inset[2] * r;
    const u = axis === 0 ? -s * z : x, v = axis === 1 ? -z : y, laid = turn && (axis === 1 ? along : (axis === 2) === along);
    m.vertex(x, y, z, n[0], n[1], n[2], laid ? v : u, laid ? u : v, low ? m.low : m.ao);
  }
  for (let i = 0; i < tris.length; i += 3) m.tri(first + tris[i], first + tris[i + 1], first + tris[i + 2]);
}

// Upright body with a rectangular outline and round corners, given as rings
// [height, half width, half depth, corner radius]; smooth from ring to ring.
export function loft(m, x, z, rings, { seg = 2, cap = true, foot = false } = {}) {
  let v = rings[0][0]; // along the outline, so that shoulders are not stretched
  if (m.thrift) seg = 1;
  const ringOf = ([y, hx, hz, r], slope, flat = 0) => {
    const start = m.count; let walk = 0;
    for (let c = 0; c <= 4; c++) for (let i = 0; i <= (c === 4 ? 0 : seg); i++) {
      const t = ((c % 4) + i / seg) * (Math.PI / 2), co = Math.cos(t), si = Math.sin(t);
      const px = [1, -1, -1, 1][c % 4] * (hx - r) + co * r, pz = [1, 1, -1, -1][c % 4] * (hz - r) + si * r;
      walk = i === 0 && c ? walk + 2 * (c % 2 ? hx - r : hz - r) : walk + (i ? (r * Math.PI) / 2 / seg : 0);
      m.vertex(x + px, y, z - pz, flat ? 0 : co, flat || slope, flat ? 0 : -si, flat ? px : walk, flat ? pz : v, m.ao);
    }
    return start;
  };
  const n = 4 * (seg + 1);
  let before = -1;
  rings.forEach((ring, k) => {
    const a = rings[Math.max(0, k - 1)], b = rings[Math.min(rings.length - 1, k + 1)];
    const slope = b[0] === a[0] ? (b[1] < a[1] ? 9 : -9) : (a[1] - b[1]) / (b[0] - a[0]);
    if (k) v += Math.hypot(ring[0] - a[0], ring[1] - a[1]);
    const start = ringOf(ring, slope);
    if (before >= 0) for (let i = 0; i < n; i++) m.quad(before + i, before + i + 1, start + i + 1, start + i);
    before = start;
  });
  if (cap) { const s = ringOf(rings[rings.length - 1], 0, 1); for (let i = 1; i < n - 1; i++) m.tri(s, s + i, s + i + 1); }
  if (foot) { const s = ringOf(rings[0], 0, -1); for (let i = 1; i < n - 1; i++) m.tri(s, s + i + 1, s + i); }
}

// Round body lying along z, from pairs [radius, z]: dials, lamps, wheels seen from the front.
export function drum(m, x, y, profile, sides = 12, cap = true) {
  let before = -1; sides = m.about(sides);
  profile.forEach(([r, z], k) => {
    const a = profile[Math.max(0, k - 1)], b = profile[Math.min(profile.length - 1, k + 1)];
    const slope = b[1] === a[1] ? (b[0] < a[0] ? 9 : -9) : (a[0] - b[0]) / (b[1] - a[1]), start = m.count;
    for (let i = 0; i <= sides; i++) { const t = (i / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); m.vertex(x + c * r, y + s * r, z, c, s, slope, t * r, z); }
    if (before >= 0) for (let i = 0; i < sides; i++) m.quad(before + i, before + i + 1, start + i + 1, start + i);
    before = start;
  });
  const [r, z] = profile[profile.length - 1];
  if (cap && r > 0.002) m.plate(x, y, z, r, sides);
}

// Front half of an upright round body, for rows of bottles behind a window.
export function half(m, x, z, profile, sides = 4) {
  let before = -1; sides = m.about(sides, 3);
  profile.forEach(([r, y], k) => {
    const a = profile[Math.max(0, k - 1)], b = profile[Math.min(profile.length - 1, k + 1)];
    const slope = b[1] === a[1] ? 9 : (a[0] - b[0]) / (b[1] - a[1]), start = m.count;
    for (let i = 0; i <= sides; i++) { const t = (i / sides) * Math.PI, c = Math.cos(t), s = Math.sin(t); m.vertex(x - c * r, y, z + s * r, -c, slope, s, t * r, y); }
    if (before >= 0) for (let i = 0; i < sides; i++) m.quad(before + i, before + i + 1, start + i + 1, start + i);
    before = start;
  });
}

// Moulding: an outline pushed from a to b along x (its points are [z, y]: bottom, front, top)
// or, `upright`, along y (points [x, z]: left, front, right). Corners are broken by r, or the
// whole outline is shaded as one curve when `round`. The grain of wood runs along it.
// `ends`: 1 closes the end at a, 2 the one at b.
export function strip(m, points, a, b, { r = 0.004, upright = false, round = false, ends = 3, lean = false } = {}) {
  if (m.thrift && r < 0.0085) r = 0;
  const lines = [], k = upright ? -1 : 1, last = points.length - 1, dirs = [];
  for (let i = 0; i < last; i++) { const p = points[i + 1][0] - points[i][0], q = points[i + 1][1] - points[i][1], len = Math.hypot(p, q) || 1; dirs.push([p / len, q / len, len]); }
  let walk = points[0][0] + points[0][1];
  if (round) points.forEach(([p, q], i) => { const s = dirs[Math.max(0, i - 1)], t = dirs[Math.min(last - 1, i)]; lines.push([p, q, k * (s[1] + t[1]), -k * (s[0] + t[0]), walk]); walk += i < last ? dirs[i][2] : 0; });
  else dirs.forEach(([p, q, len], i) => {
    const [p0, q0] = points[i], c = Math.min(r, len * 0.45), s = i ? c : 0, e = len - (i < last - 1 ? c : 0);
    lines.push([p0 + p * s, q0 + q * s, k * q, -k * p, walk + s], [p0 + p * e, q0 + q * e, k * q, -k * p, walk + e]);
    walk += len;
  });
  // `lean`: a ledge a few centimetres deep is lit much like the wall it runs along. The
  // houses' shadow casters lie deeper than that, and grazing sun would make it glow.
  if (lean) for (const l of lines) if (l[3] > 0.3) { l[2] = 0.94; l[3] = 0.34; }
  let before = -1;
  for (const [i, [p, q, np, nq, w]] of lines.entries()) {
    const ao = nq < -0.5 ? m.low : m.ao, at = upright ? m.vertex(p, a, q, np, 0, nq, w, a, m.low) : m.vertex(a, q, p, 0, nq, np, w, a, ao);
    if (upright) m.vertex(p, b, q, np, 0, nq, w, b, m.ao); else m.vertex(b, q, p, 0, nq, np, w, b, ao);
    if (before >= 0 && (round || r > 0 || i % 2)) { if (upright) m.quad(before, at, at + 1, before + 1); else m.quad(before, before + 1, at + 1, at); }
    before = at;
  }
  for (const [bit, at, turned] of [[1, a, upright], [2, b, !upright]]) if (ends & bit) {
    const s = m.count, n = bit === 1 ? -1 : 1;
    for (const [p, q] of points) if (upright) m.vertex(p, at, q, 0, n, 0, p, q); else m.vertex(at, q, p, n, 0, 0, p, q);
    for (let i = 1; i < last; i++) if (turned) m.tri(s, s + i + 1, s + i); else m.tri(s, s + i, s + i + 1);
  }
}

// Bar lying on a wall: four sides without the back, its long front edges broken by r.
export function bar(m, x0, y0, z0, x1, y1, z1, r = 0.004, ends = 0) {
  if (y1 - y0 > x1 - x0) strip(m, [[x0, z0], [x0, z1], [x1, z1], [x1, z0]], y0, y1, { r, upright: true, ends });
  else strip(m, [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], x0, x1, { r, ends });
}

// Dressed stone with n sides and broken corners, from pairs [corner radius, height] going
// up; every face is flat. `curl` lifts the corners of ring k by curl[k], as on a lantern's roof.
export function facets(m, profile, n, { turn = Math.PI / n, bevel = 0.012, curl = null } = {}) {
  const steps = curl ? 4 : 1, at = (i, r) => { const t = turn + (i / n) * Math.PI * 2; return [Math.cos(t) * r, -Math.sin(t) * r]; };
  let walk = 0;
  for (let k = 1; k < profile.length; k++) {
    const rows = [k - 1, k].map((q) => [profile[q][0], profile[q][1], curl?.[q] ?? 0]), long = Math.hypot(rows[1][0] - rows[0][0], rows[1][1] - rows[0][1]);
    const low = rows[1][1] < rows[0][1] || (rows[1][1] - rows[0][1] < 0.03 && rows[1][0] > rows[0][0]); let last = null, first = null;
    for (let i = 0; i < n; i++) {
      const mid = turn + ((i + 0.5) / n) * Math.PI * 2, slope = ((rows[0][0] - rows[1][0]) * Math.cos(Math.PI / n)) / (rows[1][1] - rows[0][1] || 1e-3), columns = [];
      for (let j = 0; j <= steps; j++) columns.push(rows.map(([r, y, up], q) => {
        const a = at(i, r), b = at(i + 1, r), edge = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-3, c = Math.min(0.2, bevel / edge), t = c + (1 - 2 * c) * (j / steps), h = up * Math.abs(2 * t - 1) ** 2.2;
        return m.vertex(a[0] + (b[0] - a[0]) * t, y + h, a[1] + (b[1] - a[1]) * t, Math.cos(mid), slope, -Math.sin(mid), (t - 0.5) * edge + i * 0.7, walk + q * long, low ? m.low : m.ao);
      }));
      for (let j = 0; j < steps; j++) m.quad(columns[j][0], columns[j + 1][0], columns[j + 1][1], columns[j][1]);
      if (last) m.quad(last[0], columns[0][0], columns[0][1], last[1]); else first = columns[0];
      last = columns[steps];
    }
    m.quad(last[0], first[0], first[1], last[1]); walk += long;
  }
}

// Outline [side, up] (left foot, over the top, right foot) carried along a path that may
// climb and bend, as the ridge of a hip does. Shallow corners are shaded round.
export function sweep(m, path, outline) {
  const lines = [], dirs = [];
  for (let i = 1; i < outline.length; i++) { const p = outline[i][0] - outline[i - 1][0], q = outline[i][1] - outline[i - 1][1], len = Math.hypot(p, q) || 1; dirs.push([-q / len, p / len, len]); }
  let walk = 0;
  outline.forEach(([p, q], i) => {
    const a = dirs[i - 1], b = dirs[i]; if (a) walk += a[2];
    if (a && b && a[0] * b[0] + a[1] * b[1] < 0.6) lines.push([p, q, a[0], a[1], walk, 0], [p, q, b[0], b[1], walk, 1]);
    else { const [x, y] = a && b ? [a[0] + b[0], a[1] + b[1]] : a ?? b; lines.push([p, q, x, y, walk, 1]); }
  });
  let before = -1, far = 0;
  path.forEach(([x, y, z], k) => {
    const a = path[Math.max(0, k - 1)], b = path[Math.min(path.length - 1, k + 1)], flat = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = -(b[2] - a[2]) / flat, sz = (b[0] - a[0]) / flat, first = m.count;
    if (k) far += Math.hypot(x - a[0], y - a[1], z - a[2]);
    for (const [p, q, np, nq, w] of lines) m.vertex(x + sx * p, y + q, z + sz * p, sx * np, nq, sz * np, far, w, nq < -0.4 ? m.low : m.ao);
    if (before >= 0) for (let i = 1; i < lines.length; i++) if (lines[i][5] || lines[i][4] !== lines[i - 1][4]) m.quad(before + i - 1, first + i - 1, first + i, before + i);
    before = first;
  });
}
