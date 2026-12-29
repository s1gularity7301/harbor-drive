// Roofs: pantiles with real relief up close, seamed metal, corrugated sheet and
// flat decks. A slope is drawn in a frame whose origin is the middle of the eave,
// x along the eave, z outwards; it climbs towards -z.
import { L, S } from './mesher.js';
import { drum, strip, sweep } from '../props/shapes.js';

const TILE = 0.265;
const roll = (t) => (t < 0.38 ? Math.cos(((t - 0.12) / 0.26) * Math.PI * 0.5) ** 2 : 0.16 * ((t - 0.69) / 0.31) ** 2);
const STEPS = [0.12, 0.26, 0.38, 0.69], FEWER = [0.12, 0.38, 0.69];
const RELIEF = 0.052;

// Flat side of a timber whose length runs from a to b: the grain follows it.
function along(m, a, b, c, d, len, wide) {
  m.face(a, b, c, d, 0, 0, len, wide);
  if (m.plain) return;
  for (let i = (m.count - 4) * 2, { U } = m; i < m.count * 2; i += 2) { const u = U[i]; U[i] = U[i + 1]; U[i + 1] = u; }
}

// Bar of rectangular section between two points, its height kept as upright as possible.
export function beam(m, a, b, width, height, { ends = true, lift = 0.5 } = {}) {
  let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  dx /= len; dy /= len; dz /= len;
  let sx = -dz, sz = dx;
  const k = Math.hypot(sx, sz);
  if (k < 1e-3) { sx = 1; sz = 0; } else { sx /= k; sz /= k; }
  // up = side x dir
  const ux = -sz * dy, uy = sz * dx - sx * dz, uz = sx * dy;
  const h0 = -height * (1 - lift), h1 = height * lift, w = width / 2;
  const at = (p, s, h) => [p[0] + sx * s + ux * h, p[1] + uy * h, p[2] + sz * s + uz * h];
  along(m, at(a, w, h0), at(b, w, h0), at(b, w, h1), at(a, w, h1), len, height);
  along(m, at(b, -w, h0), at(a, -w, h0), at(a, -w, h1), at(b, -w, h1), len, height);
  along(m, at(a, w, h1), at(b, w, h1), at(b, -w, h1), at(a, -w, h1), len, width);
  along(m, at(a, -w, h0), at(b, -w, h0), at(b, w, h0), at(a, w, h0), len, width);
  if (ends) {
    m.face(at(b, w, h0), at(b, -w, h0), at(b, -w, h1), at(b, w, h1), 0, 0, width, height);
    m.face(at(a, -w, h0), at(a, w, h0), at(a, w, h1), at(a, -w, h1), 0, 0, width, height);
  }
}

// Rafter tail under an eave: two cheeks, underside and end; its top is never seen.
function rafter(m, x, ya, yb, deep) {
  const w = 0.0225, k = 0.03, z = -0.04;
  along(m, [x + w, ya - k, z], [x + w, yb - k, -deep], [x + w, yb + k, -deep], [x + w, ya + k, z], deep, 0.06);
  along(m, [x - w, yb - k, -deep], [x - w, ya - k, z], [x - w, ya + k, z], [x - w, yb + k, -deep], deep, 0.06);
  m.face([x - w, yb - k, -deep], [x + w, yb - k, -deep], [x + w, ya - k, z], [x - w, ya - k, z], 0, 0, 0.05, deep);
  m.front(x - w, ya - k, x + w, ya + k, z);
}

const LAYER = { kawara: L.kawara, seam: L.seam, corr: L.corr };

// `cut0`, `cut1`: how far each end closes in per metre of run, for hips; they stop
// at `skirt`. `bow` hollows the slope, `lift` raises the corners, as on temples.
export function slope(m, lod, { x0, x1, run, pitch, style = 'kawara', tint = 0x666c72, cut0 = 0, cut1 = 0, skirt = Infinity, bow = 0, lift = 0, over = 0.6, soffit = 0x6b5a48, rafters = true, gutter = 0x6a625a, thick = 0.1, back = false, curve = run, high = false }) {
  const K = Math.sqrt(1 + pitch * pitch), mid = (x0 + x1) / 2, half = (x1 - x0) / 2;
  const rise = (t) => pitch * ((1 - bow) * t + (bow * t * t) / curve);
  const up = (x, t) => rise(t) + (lift ? lift * Math.abs((x - mid) / half) ** 5 * (1 - t / curve) ** 2 : 0);
  const left = (t) => x0 + cut0 * Math.min(t, skirt), right = (t) => x1 - cut1 * Math.min(t, skirt);
  const reach = (x) => {
    let t = run;
    if (cut0 && x - x0 < cut0 * Math.min(run, skirt)) t = Math.min(t, (x - x0) / cut0);
    if (cut1 && x1 - x < cut1 * Math.min(run, skirt)) t = Math.min(t, (x1 - x) / cut1);
    return Math.max(0, t);
  };
  const rows = bow || lift ? (lod ? 3 : 6) : 1;
  const relief = style === 'kawara' && lod === 0;
  m.style(relief ? L.kawaraNear : LAYER[style], tint);

  if (relief) {
    const xs = [];
    const first = Math.floor(x0 / TILE), last = Math.ceil(x1 / TILE);
    for (let c = first; c <= last; c++) for (const q of m.thrift && high ? FEWER : STEPS) {
      const x = (c + q) * TILE;
      if (x > x0 + 0.01 && x < x1 - 0.01) xs.push(x);
    }
    xs.unshift(x0); xs.push(x1);
    let before = -1;
    for (const x of xs) {
      const u = x / TILE - Math.floor(x / TILE), top = reach(x), e = 0.03;
      const h = RELIEF * roll(u), slant = (RELIEF * (roll((u + e) % 1) - roll((u + 1 - e) % 1))) / (2 * e * TILE);
      const start = m.count;
      for (let r = 0; r <= rows; r++) {
        const t = (top * r) / rows, y = up(x, t), dy = (up(x, Math.min(run, t + 0.05)) - up(x, Math.max(0, t - 0.05))) / (Math.min(run, t + 0.05) - Math.max(0, t - 0.05));
        m.vertex(x, y + h, -t, -slant, 1, dy, x, t * K);
      }
      if (before >= 0) for (let r = 0; r < rows; r++) m.quad(before + r, start + r, start + r + 1, before + r + 1);
      before = start;
    }
    // Eave tiles: the wavy lower edge and a round cap on every roll.
    m.style(L.kawaraNear, tint).shade(0.75);
    for (let i = 1; i < xs.length; i++) {
      const a = xs[i - 1], b = xs[i], ua = a / TILE - Math.floor(a / TILE), ub = b / TILE - Math.floor(b / TILE);
      const ya = up(a, 0), yb = up(b, 0), s = m.vertex(a, ya - 0.045, 0.012, 0, 0, 1, a, 0.2);
      m.vertex(b, yb - 0.045, 0.012, 0, 0, 1, b, 0.2);
      m.vertex(b, yb + RELIEF * roll(ub), 0.004, 0, 0.2, 1, b, 0.12);
      m.vertex(a, ya + RELIEF * roll(ua), 0.004, 0, 0.2, 1, a, 0.12);
      m.quad(s, s + 1, s + 2, s + 3);
    }
    if (!back) for (let c = first; c <= last; c++) { // each with a rim round its sunk face
      const x = (c + 0.12) * TILE;
      if (x > x0 + 0.04 && x < x1 - 0.04) { m.shade(0.95, 0.8); if (high) m.plate(x, up(x, 0) + 0.01, 0.026, 0.05, 7); else drum(m, x, up(x, 0) + 0.01, [[0.05, 0.0], [0.05, 0.025], [0.037, 0.021]], 9); }
    }
  } else {
    const n = lift ? 4 : 1;
    const levels = [];
    for (let r = 0; r <= rows; r++) levels.push((run * r) / rows);
    if (skirt < run) levels.push(skirt);
    levels.sort((a, b) => a - b);
    for (let r = 1; r < levels.length; r++) {
      const t0 = levels[r - 1], t1 = levels[r];
      if (t1 - t0 < 1e-3) continue;
      for (let i = 0; i < n; i++) {
        const X = (t, k) => left(t) + ((right(t) - left(t)) * k) / n;
        const a = X(t0, i), b = X(t0, i + 1), c = X(t1, i + 1), d = X(t1, i);
        const g = pitch * (1 - bow + (bow * (t0 + t1)) / curve);
        const s = m.vertex(a, up(a, t0), -t0, 0, 1, g, a, t0 * K);
        m.vertex(b, up(b, t0), -t0, 0, 1, g, b, t0 * K);
        m.vertex(c, up(c, t1), -t1, 0, 1, g, c, t1 * K);
        m.vertex(d, up(d, t1), -t1, 0, 1, g, d, t1 * K);
        m.quad(s, s + 1, s + 2, s + 3);
      }
    }
    if (m.paired) m.style(L.concrete, (tint & 0xfefefe) >> 1); // the round tile ends catch no glare along the street
    m.shade(0.7);
    if (lod || lift) for (let i = 0; i < n; i++) {
      const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n, ya = up(a, 0), yb = up(b, 0);
      m.face([a, ya - 0.06, 0], [b, yb - 0.06, 0], [b, yb, 0], [a, ya, 0], a, 0, b, 0.06);
    }
    else if (style === 'corr') wavy(m, x0, x1);
    else { m.shade(1, 0.6); strip(m, [[-0.01, -0.062], [0.006, -0.066], [0.012, -0.02], [0.024, -0.016], [0.026, 0.0], [0.014, 0.008], [-0.03, 0.008 + 0.03 * pitch]], x0, x1, { round: true, ends: 0 }); } // edge folded over a drip
    if (style === 'seam' && lod === 0 && !lift) {
      m.shade(1);
      for (let x = Math.ceil(x0 / 0.455) * 0.455; x < x1; x += 0.455) {
        const t = reach(x);
        if (t > 0.3) { beam(m, [x, up(x, 0) + 0.013, 0], [x, up(x, t) + 0.013, -t], 0.018, 0.034, { ends: false }); m.box(x - 0.012, -0.03, 0.0, x + 0.012, 0.034, 0.032, S.back); } // the seam folds down over the edge
      }
    }
  }
  // Underside, from the eave back to the wall, stopping where a hip cuts it off.
  const deep = Math.min(over + 0.06, run), n = lift ? (lod ? 4 : 8) : 1;
  const edge = (i) => x0 + 0.02 + ((x1 - x0 - 0.04) * i) / n, inner = (x) => Math.min(Math.max(x, x0 + cut0 * deep), x1 - cut1 * deep);
  for (let i = 0; i < n; i++) {
    const a = edge(i), b = edge(i + 1), c = inner(b), d = inner(a), y = -thick;
    m.style(L.vboard, soffit).shade(0.42, 0.42);
    const s = m.vertex(a, up(a, 0) + y, -0.02, 0, -1, -pitch, a, 0);
    m.vertex(b, up(b, 0) + y, -0.02, 0, -1, -pitch, b, 0);
    m.vertex(c, up(c, deep) + y, -deep, 0, -1, -pitch, c, deep);
    m.vertex(d, up(d, deep) + y, -deep, 0, -1, -pitch, d, deep);
    m.quad(s, s + 3, s + 2, s + 1);
    m.style(L.wood, soffit).shade(0.6);
    m.face([a, up(a, 0) - thick - 0.005, -0.01], [b, up(b, 0) - thick - 0.005, -0.01], [b, up(b, 0) - 0.045, -0.01], [a, up(a, 0) - 0.045, -0.01], a, 0, b, 0.06);
  }
  if (m.paired && gutter !== null && !lift) { // the round belly of the gutter as one slanting face
    m.style(L.paint, gutter).shade(0.9, 0.7).face([x0, -0.108, 0.075], [x1, -0.108, 0.075], [x1, -0.043, 0.136], [x0, -0.043, 0.136]);
    m.style(L.concrete, 0x1d1a17).shade(0.35).top(x0, 0.0, x1, 0.13, -0.05);
  }
  if (lod === 0) {
    if (rafters) {
      m.shade(0.5);
      for (let x = Math.ceil((x0 + 0.1) / 0.4) * 0.4; x < x1 - 0.05; x += 0.4) {
        const t = Math.min(deep, reach(x) - 0.04);
        if (t > 0.12) rafter(m, x, up(x, 0) - thick - 0.03, up(x, t) - thick - 0.03, t);
      }
    }
    if (gutter !== null && !lift) {
      // Half-round gutter with a rolled lip, hung on straps from the fascia.
      const y = -0.05, r = 0.056, z = 0.022 + r, { age } = m, bow = Array.from({ length: 7 }, (_, i) => { const a = Math.PI * (1 + i / 6); return [z + Math.cos(a) * r, y + Math.sin(a) * r]; });
      m.age = Math.min(age, 0.45); m.style(L.paint, gutter, 0.3).shade(0.95, 0.6);
      strip(m, [...bow, [z + r + 0.008, y + 0.004], [z + r + 0.004, y + 0.011], [z + r - 0.006, y + 0.006]], x0, x1, { round: true });
      m.shade(0.3).top(x0 + 0.002, z - r + 0.002, x1 - 0.002, z + r - 0.002, y - 0.016);
      m.shade(0.8, 0.55); const n = Math.max(1, Math.round((x1 - x0 - 0.3) / 0.75));
      for (let i = 0; i <= n; i++) {
        const x = x0 + 0.15 + ((x1 - x0 - 0.3) * i) / n; let q = null;
        for (const [k, a] of [1, 1.22, 1.5, 1.78, 2].entries()) { const e = [x, y + Math.sin(a * Math.PI) * (r + 0.004), z + Math.cos(a * Math.PI) * (r + 0.004)]; if (k) m.face([x - 0.012, q[1], q[2]], [x + 0.012, q[1], q[2]], [x + 0.012, e[1], e[2]], [x - 0.012, e[1], e[2]]); q = e; }
        m.box(x - 0.012, y, -0.01, x + 0.012, y + 0.014, z + r + 0.004, S.back); m.box(x - 0.012, y - 0.07, -0.012, x + 0.012, y, 0.0, S.back | S.top);
      }
      m.age = age;
    }
  }
}

// Cut end of corrugated sheet along the eave, 26 waves to 1.98 m as in its picture.
function wavy(m, x0, x1) {
  const wave = 1.98 / 26, step = wave / (m.thrift ? 2 : 4), n = Math.ceil((x1 - x0) / step); let before = -1; m.shade(0.9, 0.6);
  for (let i = 0; i <= n; i++) {
    const x = Math.min(x1, x0 + i * step), a = ((x + m.uo) / wave) * Math.PI * 2, y = 0.011 + 0.01 * Math.cos(a), t = Math.sin(a) * 0.8;
    const at = m.vertex(x, y, 0.03, t, 1, 0, x, 0); m.vertex(x, y - 0.005, -0.05, t, 1, 0, x, 0.08); m.vertex(x, y, 0.03, 0, 0, 1, x, 0); m.vertex(x, y - 0.004, 0.03, 0, 0, 1, x, 0.01); m.vertex(x, y - 0.004, 0.03, -t, -1, 0, x, 0, 90); m.vertex(x, y - 0.004, -0.03, -t, -1, 0, x, 0.06, 90);
    if (before >= 0) for (const q of [0, 2, 4]) m.quad(before + q + 1, before + q, at + q, at + q + 1);
    before = at;
  }
}

// Stacked ridge with a round cap and end tiles. Runs along x at height y.
function ridge(m, lod, x0, x1, y, style, tint, big = 1, high = false) {
  if (style !== 'kawara') {
    m.style(L.paint, tint, 0.15);
    if (lod) m.box(x0, y - 0.04, -0.16, x1, y + 0.05, 0.16, S.bottom);
    else strip(m, [[0.19, y - 0.085], [0.196, y - 0.065], [0.035, y + 0.022], [0.028, y + 0.058], [-0.028, y + 0.058], [-0.035, y + 0.022], [-0.196, y - 0.065], [-0.19, y - 0.085]], x0, x1, { r: 0.006 });
    return;
  }
  m.style(L.kawaraNear, tint);
  if (lod) {
    m.box(x0, y - 0.05 - 0.1 * big, -0.12 * big, x1, y + 0.24 * big, 0.12 * big, S.bottom);
    if (m.paired) for (const x of [x0, x1]) m.shade(1, 0.8).box(x - 0.05, y - 0.16 * big, -0.2 * big, x + 0.05, y + 0.33 * big, 0.2 * big, S.bottom); // end tiles stand out against the sky
    return;
  }
  // Three courses of flat tiles, each set back from the one below, under a half-round cap.
  // The lowest reaches down into the roof, however steep that is up here.
  const face = [[0.19 * big, y - 0.04 - 0.16 * big]], r = 0.075 * big; let h = y - 0.04;
  for (const [w, t] of [[0.19, 0.075], [0.155, 0.055], [0.13, 0.055]]) { face.push([w * big, h], [(w + 0.006) * big, h + t * big * 0.55], [w * big, h + t * big]); h += t * big; }
  m.shade(1, 0.6); strip(m, [...face, ...face.slice().reverse().map(([z, q]) => [-z, q])], x0, x1, { r: 0.007, ends: 0 });
  const lid = (x) => { m.shade(1); strip(m, Array.from({ length: 7 }, (_, i) => { const a = (Math.PI * i) / 6; return [Math.cos(a) * r * 1.1, h - 0.012 + Math.sin(a) * r * 1.1]; }), x, Math.min(x1, x + 0.045), { round: true, ends: high ? 0 : 3 }); };
  strip(m, Array.from({ length: 7 }, (_, i) => { const a = (Math.PI * i) / 6; return [Math.cos(a) * r, h - 0.012 + Math.sin(a) * r]; }), x0, x1, { round: true, ends: 0 });
  if (!m.thrift) for (let x = x0 + 0.27; x < x1 - 0.1; x += 0.27) lid(x); // collar of every cap tile
  for (const [x, yaw] of [[x1, Math.PI / 2], [x0, -Math.PI / 2]]) { m.push(x, y, 0, yaw); demon(m, big, high); m.pop(); }
}

// Outline of the ridge courses under their cap, for a ridge that bends.
function stack(k) {
  const side = []; let h = -0.06 * k; for (const [w, t] of [[0.17, 0.08], [0.135, 0.06]]) { side.push([-w * k, h], [-(w + 0.006) * k, h + t * k * 0.55], [-w * k, h + t * k]); h += t * k; }
  const r = 0.085 * k, cap = Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (1 - i / 8); return [Math.cos(a) * r, h - 0.012 + Math.sin(a) * r]; });
  return [...side, ...cap, ...side.reverse().map(([p, q]) => [-p, q])];
}

// End tile of a ridge: a shouldered plate with curled feet, a ringed boss on its face.
const PLATE = [[0.0, -0.15], [0.2, -0.17], [0.25, -0.13], [0.255, -0.08], [0.225, -0.05], [0.2, -0.02], [0.185, 0.07], [0.165, 0.15], [0.13, 0.2], [0.125, 0.27], [0.1, 0.325], [0.05, 0.35], [0.0, 0.355]];
function demon(m, k, high) {
  const half = high ? PLATE.filter((q, i) => i % (m.thrift ? 3 : 2) === 0) : PLATE, ring = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])], n = ring.length, side = m.count; m.shade(1, 0.8);
  for (let i = 0; i <= n; i++) { const [x, y] = ring[i % n], [a, b] = ring[(i + n - 1) % n], [c, d] = ring[(i + 1) % n], nx = d - b, ny = a - c; for (const [z, e, nz] of [[-0.04, 1, 0], [0.05, 1, 0.3], [0.066, 0.93, 1.6]]) m.vertex(x * k * e, (y - 0.08) * k * e + 0.08 * k, z, nx * 9, ny * 9, nz * 2, i * 0.05, z); }
  for (let i = 0; i < n; i++) for (const q of [0, 1]) { const s = side + i * 3 + q; m.quad(s + 1, s, s + 3, s + 4); }
  const mid = m.vertex(0, 0.08 * k, 0.066, 0, 0, 1, 0, 0); for (let i = 0; i <= n; i++) { const [x, y] = ring[i % n]; m.vertex(x * k * 0.93, (y - 0.08) * k * 0.93 + 0.08 * k, 0.066, 0, 0, 1, x, y); }
  for (let i = 0; i < n; i++) m.tri(mid, mid + 1 + i, mid + 2 + i);
  if (high && m.thrift) return;
  if (high) { drum(m, 0, 0.12 * k, [[0.105 * k, 0.066], [0.095 * k, 0.09], [0.075 * k, 0.076], [0.03 * k, 0.098]], 11); for (const s of [-1, 1]) drum(m, s * 0.19 * k, -0.09 * k, [[0.045 * k, 0.066], [0.03 * k, 0.086]], 7); return; }
  drum(m, 0, 0.12 * k, [[0.105 * k, 0.066], [0.1 * k, 0.088], [0.086 * k, 0.09], [0.08 * k, 0.076], [0.055 * k, 0.08], [0.035 * k, 0.098]], 16);
  for (const s of [-1, 1]) drum(m, s * 0.19 * k, -0.09 * k, [[0.045 * k, 0.066], [0.04 * k, 0.082], [0.022 * k, 0.08], [0.012 * k, 0.09]], 10);
}

// Edge tiles up a gable, one to a course: a flap hanging over the barge board under a round
// back, each lapping over the one below. Origin at the foot, climbing towards -z; `s`: which
// side is outside.
function vergeTiles(m, run, pitch, s, high) {
  const step = 0.235, slope = Math.sqrt(1 + pitch * pitch), n = Math.floor((run * slope) / step), len = (run * slope) / n, turn = Math.atan(pitch);
  m.pitch(turn); m.shade(1, 0.75);
  const out = high ? [[0.088, -0.075], [0.082, 0.045], [0.005, 0.064], [-0.085, 0.028]] : [[0.088, -0.075], [0.089, 0.025], [0.064, 0.068], [0.018, 0.07], [-0.02, 0.035], [-0.085, 0.028]];
  for (let i = 0; i < n; i++) {
    const z = -i * len, first = m.count;
    out.forEach(([x, y], k) => { const a = out[Math.max(0, k - 1)], b = out[Math.min(out.length - 1, k + 1)], nx = b[1] - a[1], ny = a[0] - b[0]; m.vertex(s * x, y + 0.026, z + 0.02, s * nx, ny, 0.1, k * 0.05, 0.02 + i * len); m.vertex(s * x * 0.94, y - 0.004, z - len, s * nx, ny, 0.1, k * 0.05, i * len + len * 0.8); });
    for (let k = 0; k < out.length - 1; k++) { const q = first + k * 2; if (s > 0) m.quad(q, q + 1, q + 3, q + 2); else m.quad(q, q + 2, q + 3, q + 1); }
    const lip = m.count; m.shade(0.8); for (const [x, y] of out) { m.vertex(s * x, y + 0.026, z + 0.02, 0, 0, 1, x, 0.02); m.vertex(s * x * 0.9, y - 0.004, z + 0.02, 0, 0, 1, x, 0); } m.shade(1, 0.75);
    for (let k = 0; k < out.length - 1; k++) { const q = lip + k * 2; if (s > 0) m.quad(q, q + 2, q + 3, q + 1); else m.quad(q, q + 1, q + 3, q + 2); }
  }
}

// A whole roof over a body `w` along the ridge and `d` across it, wall tops at y = 0,
// origin at the middle of the plan. type: gable | hip | irimoya | shed | flat. `dull`: which
// of the sides +z, -z, +x, -x nobody looks at closely; they get their distant version.
export function roof(m, lod, o) {
  const { w, d, pitch = 0.42, over = 0.6, verge = 0.4, type = 'gable', style = 'kawara', tint, trim = 0x4d4136, bow = 0, lift = 0, big = 1, thick = 0.1, dull = [] } = o;
  const run = d / 2 + over, y0 = -over * pitch * (1 - bow) + thick, high = o.high || m.thrift; // `high`: seen from far below only
  const shared = { high, pitch, style, tint, over, bow, lift, thick, soffit: o.soffit, rafters: o.rafters, gutter: o.gutter };
  if (type === 'shed') {
    const full = d + over + 0.3;
    m.push(0, y0, d / 2 + over).move(0, 0, 0);
    slope(m, lod, { ...shared, x0: -w / 2 - verge, x1: w / 2 + verge, run: full });
    m.style(L.paint, trim).shade(0.7);
    for (const s of [-1, 1]) beam(m, [s * (w / 2 + verge), -0.06, 0], [s * (w / 2 + verge), full * pitch - 0.06, -full], 0.05, 0.16);
    m.back(-w / 2 - verge, full * pitch - 0.16, w / 2 + verge, full * pitch, -full);
    m.pop();
    return;
  }
  const hip = type === 'hip' ? 1 : type === 'irimoya' ? 1 : 0;
  const skirt = type === 'irimoya' ? over + (o.skirt ?? d * 0.22) : Infinity;
  const x1 = w / 2 + (hip ? over : verge);
  const level = (side) => (dull[side] ? 1 : lod);
  for (const [i, yaw] of [0, Math.PI].entries()) {
    m.push(0, 0, 0, yaw).move(0, y0, d / 2 + over);
    slope(m, level(i), { ...shared, x0: -x1, x1, run, cut0: hip, cut1: hip, skirt, });
    m.pop();
  }
  const rise = (t) => y0 + pitch * ((1 - bow) * t + (bow * t * t) / run), top = rise(run);
  if (!hip) {
    ridge(m, lod, -x1, x1, top, style, tint, big, high);
    // Verge: edge tiles over a barge board, in as many pieces as the slope has bends.
    const bends = bow || lift ? (lod ? 3 : 6) : 1, edge = (i) => { const t = (run * i) / bends; return [rise(t) + lift * (1 - t / run) ** 2, run - t]; };
    const follow = (piece) => { for (let i = 0; i < bends; i++) piece(edge(i), edge(i + 1), i); };
    for (const s of [-1, 1]) for (const f of [-1, 1]) {
      const e = s * (w / 2 + verge - 0.05), far = level(f > 0 ? 0 : 1) && level(s > 0 ? 2 : 3);
      m.style(style === 'kawara' ? L.kawaraNear : L.paint, tint);
      if (far || bow) follow((a, b) => beam(m, [e + s * 0.02, a[0] - 0.01, f * a[1]], [e + s * 0.02, b[0] - 0.01, f * b[1]], 0.17, 0.1));
      else if (style === 'kawara') { m.push(e + s * 0.02, y0, f * run, f > 0 ? 0 : Math.PI); vergeTiles(m, run, pitch, s * f, high); m.pop(); }
      else { beam(m, [e + s * 0.03, y0 - 0.03, f * run], [e + s * 0.03, top - 0.03, 0], 0.05, 0.13); beam(m, [e - s * 0.03, y0 + 0.022, f * run], [e - s * 0.03, top + 0.022, 0], 0.13, 0.03); }
      m.style(L.wood, trim).shade(0.8);
      follow((a, b, i) => beam(m, [e, a[0] - 0.13, f * (a[1] - (i ? 0 : 0.04))], [e, b[0] - 0.13, f * b[1]], 0.045, 0.17, { ends: lod === 0 && !i }));
      // Underside of the overhang along the gable.
      m.style(L.vboard, o.soffit ?? 0x6b5a48).shade(0.45);
      follow((l, h) => {
        const a = [s * w / 2, l[0] - 0.12, f * l[1]], b = [e, l[0] - 0.12, f * l[1]], c = [e, h[0] - 0.12, f * h[1]], q = [s * w / 2, h[0] - 0.12, f * h[1]];
        if (s * f > 0) m.face(b, a, q, c); else m.face(a, b, c, q);
      });
    }
  } else {
    // Ends. The hip meets the long slope where both have run the same distance.
    const ends = Math.min(run, skirt);
    for (const [i, yaw] of [Math.PI / 2, -Math.PI / 2].entries()) {
      m.push(0, 0, 0, yaw).move(0, y0, w / 2 + over);
      slope(m, level(2 + i), { ...shared, x0: -run, x1: run, run: type === 'hip' ? run : skirt + 0.25, cut0: 1, cut1: 1, skirt: Infinity, curve: run });
      m.pop();
    }
    const at = (sx, sz, t) => [sx * (x1 - t), rise(t) + 0.06 + (lift ? lift * (1 - t / run) ** 2 : 0), sz * (run - t)];
    m.style(style === 'kawara' ? L.kawaraNear : L.paint, tint);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      if (style === 'kawara' && !(level(sz > 0 ? 0 : 1) && level(sx > 0 ? 2 : 3))) { // the same stacked courses as on the ridge, an end tile at the foot
        const k = big * 0.72, n = lift ? 12 : 6, path = Array.from({ length: n + 1 }, (_, i) => at(sx, sz, (ends * i) / n)), foot = path[0];
        m.shade(1, 0.6); sweep(m, path, stack(k)); m.push(foot[0], foot[1] - 0.02, foot[2], Math.atan2(sx, sz)); demon(m, k * 0.9, high); m.pop();
        continue;
      }
      const n = bow || lift ? (lod ? 3 : 4) : 1;
      for (let i = 0; i < n; i++) beam(m, at(sx, sz, (ends * i) / n), at(sx, sz, (ends * (i + 1)) / n), 0.24 * big, 0.2 * big, { ends: i === 0 });
    }
    if (type === 'irimoya') {
      const gx = x1 - skirt; // gable plane
      for (const s of [-1, 1]) {
        m.style(L.vboard, o.gableTint ?? 0xe6e0d2);
        const lo = rise(skirt) - 0.05, half = run - skirt;
        const p = [s * (gx - 0.25), lo, half], q = [s * (gx - 0.25), lo, -half], t = [s * (gx - 0.25), top - 0.05, 0];
        if (s > 0) m.triangle(p, q, t); else m.triangle(q, p, t);
        for (const f of [-1, 1]) {
          m.style(L.wood, trim);
          beam(m, [s * (gx - 0.08), lo + 0.02, f * half], [s * (gx - 0.08), top - 0.06, 0], 0.07, 0.24);
          m.style(L.kawaraNear, tint);
          beam(m, [s * (gx - 0.03), lo + 0.17, f * half], [s * (gx - 0.03), top + 0.08, 0], 0.22, 0.14);
        }
        m.style(L.wood, trim).box(s * gx - 0.06, top - 0.75, -0.12, s * gx + 0.06, top - 0.3, 0.12);
      }
      ridge(m, lod, -gx, gx, top, style, tint, big, high);
    } else if (w / 2 + over > run + 0.05) ridge(m, lod, -(x1 - run), x1 - run, top, style, tint, big, high);
  }
}

// Plain stand-in for the shadow pass: the slopes with their eaves, and the gables.
export function roofProxy(m, { w, d, pitch = 0.42, over = 0.6, verge = 0.4, type = 'gable' }) {
  const run = d / 2 + over, y0 = -over * pitch, top = (d / 2) * pitch;
  if (type === 'flat') return;
  if (type === 'shed') {
    const x = w / 2 + verge, z0 = d / 2 + over, z1 = -d / 2 - 0.3, h = (z0 - z1) * pitch + y0;
    m.face([-x, y0, z0], [x, y0, z0], [x, h, z1], [-x, h, z1]);
    return;
  }
  const hip = type === 'hip', x = w / 2 + (type === 'gable' ? verge : over), r = hip ? Math.max(0.05, x - run) : type === 'irimoya' ? x - over - d * 0.22 : x;
  for (const f of [-1, 1]) {
    m.face([-x * f, y0, run * f], [x * f, y0, run * f], [r * f, top, 0], [-r * f, top, 0]);
    if (type === 'gable') m.triangle([f * w / 2, 0, f * d / 2], [f * w / 2, 0, -f * d / 2], [f * w / 2, top, 0]);
    else m.triangle([f * x, y0, f * run], [f * x, y0, -f * run], [f * r, top, 0]);
  }
}
