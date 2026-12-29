// Rock beside the road: beds that dip along the coast, parted by upright joints into
// blocks that stand out or lie back by a hand's breadth. The blocks are laid over the
// ground of the cuts, which is what stays visible from afar.
import { hash2, noise2, rng } from '../core/math.js';
import { HARD } from './roadMesher.js';
import { wallTops } from './roadBarriers.js';
import { LEFT, RIGHT } from './trackProfile.js';

const STEP = 2; // metres between the cross-sections that are measured
const TONES = [[1, 0.97, 0.9], [1.12, 1.01, 0.84], [0.76, 0.74, 0.71], [1.04, 0.86, 0.66], [0.9, 0.89, 0.85]];
const MOSS = [0.62, 0.7, 0.36];
// Steel nets over the loosest stretches.
export const NETS = [[LEFT, 3050, 3150], [LEFT, 3450, 3550]];

export function buildCliffs({ plan, profile, stations, meshers }) {
  const { least, most } = plan.beds, random = rng(1707), floors = [-360], tone = [];
  while (floors[floors.length - 1] < 60) { floors.push(floors[floors.length - 1] + least + (most - least) * random() ** 1.4); tone.push([0, 0, 0, 1, 1, 2, 2, 3, 4][Math.floor(random() * 9)]); }
  // Beds rise and fall along the road; `level` turns a height into a place in the pile.
  const fold = (s) => 0.085 * s + 2.4 * Math.sin(s / 61 + 1.3) + 0.8 * Math.sin(s / 23);
  const tops = wallTops({ profile, stations });
  const point = (st, l, y) => [st.x + st.lx * l, y, st.z + st.lz * l];

  for (const side of [LEFT, RIGHT]) for (const { s0, s1, kind } of profile.faceRuns(side)) {
    if (kind !== 'rock') continue;
    const sign = side === LEFT ? 1 : -1, cuts = new Map();
    // The slope at one place, as pairs of height and distance from the road's edge.
    const cut = (k) => {
      if (cuts.has(k)) return cuts.get(k);
      const s = Math.min(s1 - 0.1, Math.max(s0 + 0.1, k * STEP)), st = stations.station(s), wall = profile.valueAt('wall', side, s);
      // Above a retaining wall the rock starts behind the coping, not in front of the wall.
      const held = tops.face(side, s), behind = held ? profile.valueAt('shelf', side, s) + held.height / 9 + 0.2 : 0;
      const from = Math.max(0.6, behind, profile.valueAt('shelf', side, s) + wall / 9 + 0.05), to = Math.max(from, stations.crest(st, side)), line = [];
      let last = -Infinity;
      if (to - from > 0.5) for (let d = from; d < to + 0.6; d += 0.6) {
        const y = stations.beside(st, side, Math.min(d, to))[1];
        if (y > last + 0.02) { line.push([y, d]); last = y; }
      }
      const foot = held ? Math.max(line[0]?.[0], held.foot + held.height + 0.4) : line[0]?.[0];
      const found = line.length > 2 && last - foot > 1.2 ? { st, line, foot, top: last, behind } : null;
      cuts.set(k, found);
      return found;
    };
    const out = (c, y) => {
      const { line } = c;
      if (y <= line[0][0]) return line[0][1];
      for (let i = 1; i < line.length; i++) if (y <= line[i][0]) { const [a, p] = line[i - 1], [b, q] = line[i]; return p + ((q - p) * (y - a)) / (b - a); }
      return line[line.length - 1][1];
    };
    // Everything needed at one place along the road, between two measured sections.
    const here = (s) => {
      const a = cut(Math.floor(s / STEP)), b = cut(Math.floor(s / STEP) + 1), f = s / STEP - Math.floor(s / STEP);
      if (!a || !b) return null;
      const mix = (p, q) => p + (q - p) * f;
      return { st: stations.station(s), s, foot: mix(a.foot, b.foot) - 0.25, top: mix(a.top, b.top), d: (y) => mix(out(a, y), out(b, y)), behind: mix(a.behind, b.behind) };
    };

    // Which beds come to light here at all.
    let lowest = Infinity, highest = -Infinity;
    for (let k = Math.floor(s0 / STEP); k <= Math.ceil(s1 / STEP); k++) { const c = cut(k); if (c) { lowest = Math.min(lowest, c.foot - 0.3 - fold(k * STEP) + 25); highest = Math.max(highest, c.top - fold(k * STEP) + 25); } }
    for (let bed = 0; bed + 1 < floors.length; bed++) {
      if (floors[bed + 1] < lowest || floors[bed] > highest) continue;
      // The line between two beds is a worn one: it wanders by a hand's breadth.
      const line = (k, s) => floors[k] + fold(s) - 25 + 0.34 * (noise2(s / 3.1, k * 5.7) - 0.5) + 0.2 * (noise2(s / 0.9, k * 3.1 + 40) - 0.5);
      let before = null; // the block to the left: how far it stands out where it ends
      for (let s = s0 + 1 + 2 * hash2(bed, 7), j = 0; s < s1 - 1.2; j++) {
        const luck = hash2(bed * 13 + 5, j * 7 + side), long = 0.9 + 3 * hash2(bed + 31, j) ** 1.3, from = s, end = Math.min(s1 - 1, s + long);
        const near = cut(Math.floor((s + end) / 2 / STEP)), rise = fold(s) - 25;
        s = end;
        if (!near || floors[bed + 1] + rise < near.foot - 1.5 || floors[bed] + rise > near.top + 1.5) { before = null; continue; }
        // Joints lean, each its own way, and both blocks share the lean.
        const slant = (q) => 0.55 * (hash2(bed + 71, q) - 0.5) * (floors[bed + 1] - floors[bed]), places = [[from, slant(j)], [(from + end) / 2, 0.5 * (slant(j) + slant(j + 1))], [end, slant(j + 1)]];
        const low = [], mid = [], high = [], back = [], under = [], rows = [];
        // Half of them go on from their neighbour without a step.
        let proud = 0.13 + 0.26 * luck * luck + (luck > 0.92 ? 0.2 : 0);
        const welded = before && hash2(bed, j + 90) < 0.5;
        if (welded) proud = before.proud;
        const turn = 0.16 * (hash2(j + 4, bed) - 0.5), bow = 0.1 * (hash2(j + 9, bed + 3) - 0.4), lean = 0.08 * hash2(bed + 3, j + 17), worn = 0.05 + 0.13 * hash2(j, bed + 11);
        const outwards = [proud, Math.max(0.1, proud + turn / 2 + bow), Math.max(0.1, proud + turn)];
        let whole = true;
        places.forEach(([at0, tilt], i) => {
          const c = here(at0 - tilt), e = here(at0 + tilt);
          if (!c || !e) { whole = false; return; }
          const y0 = Math.max(line(bed, c.s), c.foot), y1 = Math.max(y0, Math.min(line(bed + 1, e.s), e.top)), y = y0 + (y1 - y0) * 0.72;
          const put = (q, h, o) => point(q.st, sign * (q.st.hw + Math.max(q.d(h) - o, q.behind)), h);
          const middle = { st: stations.station(at0 + 0.44 * tilt), s: at0 + 0.44 * tilt, behind: c.behind, d: (h) => 0.28 * c.d(h) + 0.72 * e.d(h) };
          rows.push([y0, y, y1, c.s, middle.s, e.s, c.st.y]);
          low.push(put(c, y0, outwards[i])); mid.push(put(middle, y, outwards[i] - 0.4 * lean)); high.push(put(e, y1, outwards[i] - lean - worn));
          back.push(put(e, y1, -0.12)); under.push(put(c, y0, -0.12));
        });
        if (!whole || rows.every(([a, , b]) => b - a < 0.08)) { before = null; continue; }
        const m = meshers.for(stations.chunkAt(from + 0.5)).only('near'), [tr, tg, tb] = TONES[tone[bed]], v = 0.95 + 0.1 * hash2(j, bed + 55), rgb = [tr * v, tg * v, tb * v];
        const sheet = (a, b, i, k, tint, u, w, va, vb) => { // a below or before b, seen from the road
          m.style(HARD.rock, tint);
          const start = m.count, [p, q, r, t] = side === LEFT ? [a[k], a[i], b[i], b[k]] : [a[i], a[k], b[k], b[i]], [e, f] = side === LEFT ? [k, i] : [i, k];
          let nx = (q[1] - p[1]) * (t[2] - p[2]) - (q[2] - p[2]) * (t[1] - p[1]), ny = (q[2] - p[2]) * (t[0] - p[0]) - (q[0] - p[0]) * (t[2] - p[2]), nz = (q[0] - p[0]) * (t[1] - p[1]) - (q[1] - p[1]) * (t[0] - p[0]);
          const l = 1 / (Math.hypot(nx, ny, nz) || 1);
          nx *= l; ny *= l; nz *= l;
          m.vertex(...p, nx, ny, nz, rows[e][u], va(e)); m.vertex(...q, nx, ny, nz, rows[f][u], va(f)); m.vertex(...r, nx, ny, nz, rows[f][w], vb(f)); m.vertex(...t, nx, ny, nz, rows[e][w], vb(e));
          m.quad(start, start + 1, start + 2, start + 3);
        };
        const y0 = (i) => rows[i][0], y = (i) => rows[i][1], y1 = (i) => rows[i][2], eye = rows[0][6];
        for (const [i, k] of [[0, 1], [1, 2]]) {
          if (Math.max(y1(i) - y0(i), y1(k) - y0(k)) < 0.06) continue;
          sheet(low, mid, i, k, rgb, 3, 4, y0, y);
          sheet(mid, high, i, k, rgb, 4, 5, y, y1);
          // From the road one sees what lies on top below the eye, and the underside above it.
          if (y1(i) < eye + 2.4 && y1(i) < near.top - 0.05) sheet(high, back, i, k, MOSS, 5, 5, () => 0, () => 0.4);
          if (y0(i) > eye + 1.2 && y0(i) > near.foot + 0.05) sheet(under, low, i, k, [tr * 0.42, tg * 0.42, tb * 0.42], 3, 3, () => 0, () => 0.4);
        }
        // The side of the prouder of two neighbours shows at the joint.
        const step = before ? proud - before.proud : proud + 0.1, tall = y1(0) - y0(0);
        if (Math.abs(step) > 0.03 && tall > 0.06) {
          const { st } = here(from), away = (w) => [w[0] + st.lx * sign * step, w[1], w[2] + st.lz * sign * step], a = away(low[0]), b = away(high[0]);
          m.style(HARD.rock, rgb.map((q) => q * 0.8));
          if ((step > 0) === (side === LEFT)) m.face(low[0], a, b, high[0], [0, Math.abs(step)], [y0(0), y1(0)]);
          else m.face(a, low[0], high[0], b, [0, Math.abs(step)], [y0(0), y1(0)]);
        }
        m.only();
        before = { proud: outwards[2] };
      }
    }
  }

  // Cables of the nets: one down every three metres, others across them.
  for (const [side, s0, s1] of plan.cheap ? [] : NETS) {
    const sign = side === LEFT ? 1 : -1;
    let before = null;
    for (let s = s0; s <= s1; s += 2.5) {
      const st = stations.station(s), m = meshers.for(stations.chunkAt(s)).only('near').style(HARD.concrete, [0.3, 0.3, 0.29]); // dull: bare steel glares against the sun
      const from = profile.valueAt('shelf', side, s) + profile.valueAt('wall', side, s) / 9 + 0.1, to = stations.crest(st, side) + 0.4, line = [];
const face = Array.from({ length: 8 }, (_, i) => { const d = from + ((to - from) * i) / 7; return { d, p: stations.beside(st, side, d) }; });
      for (const { d, p } of face) {
        // A net hangs from ledge to ledge and does not follow the hollows between them.
        let out = d;
        for (const u of face) for (const v of face) if (u.p[1] <= p[1] && v.p[1] >= p[1] && v.p[1] - u.p[1] > 0.1) out = Math.min(out, u.d + ((v.d - u.d) * (p[1] - u.p[1])) / (v.p[1] - u.p[1]));
        const k = sign * (out - d - 0.5);
        line.push([p[0] + st.lx * k, p[1] + 0.16, p[2] + st.lz * k]);
      }
      const wire = (a, b, w) => { const T = w > 0 ? [st.hx * 0.018, 0, st.hz * 0.018] : [0, 0.018, 0]; const f = [[a[0] - T[0], a[1] - T[1], a[2] - T[2]], [a[0] + T[0], a[1] + T[1], a[2] + T[2]], [b[0] + T[0], b[1] + T[1], b[2] + T[2]], [b[0] - T[0], b[1] - T[1], b[2] - T[2]]]; m.face(...f); };
      for (let i = 0; i < 7; i++) wire(line[i], line[i + 1], 1);
      if (before) for (const i of [0, 2, 4, 6, 7]) wire(before[i], line[i], 0);
      m.only();
      before = line;
    }
  }
}
