// Roadside design along the lap: what sits beyond each road edge, as smooth
// numeric profiles and stepped styles keyed by arc length. Shared by the road
// mesh, the terrain corridor, the colliders and ground().
//
// Everything is per side: LEFT = 0 (driver's left, lateral > 0), RIGHT = 1.
import { smoothLoop } from './trackLine.js';

export const LEFT = 0;
export const RIGHT = 1;

export const QUAY = { edgeZ: 632, deckY: 2.92, x0: -500, x1: 330 };

// [s, value]: value holds from s until the next entry.
const BARRIER = [
  [[0, 'none'], [1290, 'cut'], [1404, 'rail'], [1936, 'cut'], [2461, 'tunnel'], [2762, 'cut'],
    [3936, 'rail'], [4083, 'bridge'], [4330, 'rail'], [4460, 'none']],
  [[0, 'parapet'], [786, 'none'], [1196, 'rail'], [1556, 'cut'], [1778, 'rail'], [2422, 'cut'],
    [2461, 'tunnel'], [2762, 'cut'], [2798, 'rail'], [4083, 'bridge'], [4330, 'rail'], [4436, 'parapet']],
];

// Face of the cut above the shelf, used for materials and frames.
const FACE = [
  [[0, 'grass'], [1290, 'frame'], [1404, 'grass'], [1790, 'rock'], [1936, 'grass'], [2150, 'frame'],
    [2330, 'rock'], [2762, 'grass'], [2884, 'rock'], [3262, 'frame'], [3398, 'rock'], [3720, 'grass']],
  [[0, 'grass'], [2400, 'rock'], [2800, 'grass']],
];

// What lies between the kerb and the hedge, wall or rail. Nature plants to match
// (src/world/nature/undergrowth.js): when a border moves here, it has to move there.
//   town    as built             grass   green up to the kerb     bank    long grass
//   forest  dark soil, leaves    bare    paved up to the wall     drain   covered drain
//   coast   sand and shell
const VERGE = [
  [[0, 'town'], [1290, 'bare'], [1404, 'grass'], [1520, 'bank'], [1660, 'grass'], [1800, 'bank'], [1936, 'forest'], [2150, 'bare'],
    [2332, 'forest'], [2461, 'bare'], [2900, 'drain'], [3080, 'coast'], [3262, 'bare'], [3398, 'drain'], [3560, 'grass'],
    [3720, 'coast'], [3850, 'grass'], [3936, 'coast'], [4460, 'town']],
  [[0, 'town'], [1196, 'grass'], [1330, 'bank'], [1450, 'grass'], [1556, 'bare'], [1778, 'grass'], [1936, 'forest'], [2110, 'bank'],
    [2230, 'forest'], [2422, 'bare'], [2798, 'coast'], [3220, 'grass'], [3360, 'coast'], [3680, 'bank'], [3800, 'coast'], [4436, 'town']],
];

// Numeric profiles: [s, value], linear between entries, then smoothed.
const list = (...entries) => entries;
const NUMERIC = {
  // Level ground beyond the road edge before the cut or fill slope starts.
  shelf: [
    list([0, 46], [700, 46], [800, 17], [1220, 16], [1285, 1.7], [1400, 1.7], [1412, 2.3], [1770, 2.3],
      [1800, 4.2], [1910, 4.2], [1936, 1.6], [2440, 1.6], [2461, 1.5], [2762, 1.5], [2790, 1.9], [3700, 1.9],
      [3930, 2.4], [4083, 2.2], [4330, 2.2], [4440, 6], [4510, 46], [4588, 46]),
    list([0, 9], [740, 9], [800, 15], [1170, 14], [1215, 2.1], [1540, 2.3], [1560, 1.6], [1770, 1.6],
      [1786, 2.1], [2410, 2.1], [2428, 1.5], [2762, 1.5], [2800, 2.1], [4330, 2.1], [4430, 3], [4470, 5],
      [4520, 9], [4588, 9]),
  ],
  // Slope of the cut (rise over run) above the toe wall.
  up: [
    list([0, 0.45], [800, 0.6], [1200, 0.8], [1290, 1.0], [1400, 1.0], [1420, 0.7], [1780, 0.7], [1800, 1.5],
      [1920, 1.4], [1940, 1.0], [2150, 1.0], [2320, 1.05], [2345, 2.2], [2461, 2.2], [2762, 2.2], [2765, 2.1], [2779, 1.15], [2872, 1.2], [2894, 2.3], [3240, 2.5],
      [3266, 1.05], [3394, 1.05], [3416, 2.4], [3690, 2.1], [3760, 1.0], [4588, 0.45]),
    list([0, 0.6], [1550, 0.6], [1570, 0.9], [1770, 0.9], [1800, 0.7], [2400, 0.8], [2425, 2.2], [2790, 2.2],
      [2830, 1.2], [4588, 0.6]),
  ],
  // Slope of the fill.
  down: [
    list([0, 0.6], [4588, 0.6]),
    list([0, 0.7], [800, 0.75], [1200, 0.62], [2300, 0.62], [2800, 0.85], [4083, 0.85], [4330, 0.6], [4588, 0.6]),
  ],
  // Near-vertical retaining wall at the toe of the cut.
  wall: [
    list([0, 0], [800, 0], [850, 2.2], [1200, 2.2], [1270, 1.2], [1400, 1.0], [1412, 0], [1925, 0], [1945, 1.7],
      [2140, 1.7], [2165, 1.1], [2330, 1.2], [2390, 3.4], [2452, 9.2], [2461, 9.4], [2762, 9.4], [2764, 9.0],
      [2777, 1.5], [2850, 1.4], [2900, 0], [3258, 0], [3272, 1.0], [3392, 1.0], [3404, 0], [4588, 0]),
    list([0, 0], [1556, 0], [1566, 2.3], [1764, 2.3], [1776, 0], [2408, 0], [2430, 3.5], [2454, 9.2], [2461, 9.4],
      [2762, 9.4], [2768, 9.0], [2796, 2.5], [2804, 0], [4588, 0]),
  ],
  // Kerb height; zero leaves the gutter flush with the road.
  kerb: [
    list([0, 0.14], [786, 0.14], [790, 0], [1286, 0], [1290, 0.11], [1400, 0.11], [1404, 0], [1932, 0], [1936, 0.11],
      [2461, 0.11], [2762, 0.11], [3930, 0.11], [3936, 0], [4470, 0], [4474, 0.14], [4588, 0.14]),
    list([0, 0], [1552, 0], [1556, 0.11], [1772, 0.11], [1778, 0], [2418, 0], [2422, 0.11], [2790, 0.11],
      [2798, 0], [4588, 0]),
  ],
  // Concrete strip beside the asphalt (gutter), then total paved width.
  gutter: [
    list([0, 0.4], [780, 0.4], [800, 0.45], [1290, 0.45], [1400, 0.5], [1410, 0.3], [1930, 0.3], [1940, 0.5],
      [3930, 0.5], [3940, 0.3], [4460, 0.3], [4480, 0.4], [4588, 0.4]),
    list([0, 0.5], [780, 0.5], [800, 0.45], [1190, 0.45], [1200, 0.3], [1550, 0.3], [1560, 0.5], [1770, 0.5],
      [1780, 0.3], [2416, 0.3], [2424, 0.5], [2790, 0.5], [2800, 0.3], [4430, 0.3], [4440, 0.5], [4588, 0.5]),
  ],
  walk: [
    list([0, 2.6], [784, 2.6], [790, 0.05], [4468, 0.05], [4476, 2.6], [4588, 2.6]),
    list([0, 0.05], [4588, 0.05]),
  ],
  // Natural ground 6 m and 34 m beyond the road edge, relative to the road.
  near: [
    list([0, 0.1], [800, 0.1], [1240, 0.6], [1290, 4.5], [1380, 4], [1410, 0], [1540, -1.5], [1770, -1.4],
      [1800, 2.5], [1910, 3.4], [2140, 3], [2170, 5.5], [2320, 6], [2400, 7.5], [2461, 9.6], [2762, 9.8],
      [2800, 8.6], [2900, 9], [2990, 11.5], [3080, 7], [3180, 11], [3262, 8], [3400, 8], [3480, 11.5], [3600, 7],
      [3690, 6], [3800, 3], [3930, 1], [4083, -0.6], [4330, -0.4], [4460, 0], [4588, 0.1]),
    list([0, 0], [800, -0.2], [1190, -0.4], [1240, -1.6], [1540, -2.4], [1558, 2.4], [1766, 3], [1790, 0.4],
      [1930, -1.8], [2300, -2], [2400, -1], [2432, 6], [2461, 9.6], [2762, 9.6], [2790, 5], [2812, -1.6], [2900, -3],
      [4083, -2.6], [4330, -0.8], [4588, 0]),
  ],
  far: [
    list([0, 0.4], [800, 2.5], [1000, 7], [1240, 9], [1290, 15], [1380, 13], [1410, 0], [1540, -8], [1770, -7],
      [1800, 14], [1910, 16], [2140, 13], [2320, 15], [2461, 14], [2762, 17], [2900, 24], [3400, 24], [3690, 17],
      [3930, 6], [4083, 0], [4330, -2], [4460, 0.2], [4588, 0.4]),
    list([0, -1], [800, -2], [1190, -3.5], [1240, -9], [1540, -12], [1558, 9], [1766, 10], [1790, 3], [1930, -9],
      [2300, -8], [2400, -5], [2461, 13], [2762, 14], [2800, -4], [2830, -12], [4083, -9], [4330, -3], [4588, -1]),
  ],
};

const SIGMA = {
  shelf: 5, up: 5, down: 8, wall: 3, kerb: 0.5, gutter: 2, walk: 1.2, near: 8, far: 14,
};

// Portal and abutment stations in the lists above are rounded; snap them to the
// exact section limits so styles change precisely at the structures.
const snapper = (track) => {
  const named = Object.fromEntries(track.sections.map((q) => [q.name, q]));
  const exact = [named.tunnel.s0, named.tunnel.s1, named.bridge.s0, named.bridge.s1];
  return (entries) => entries.map(([s, v]) => [exact.find((e) => Math.abs(e - s) < 1) ?? s, v]);
};

const stepAt = (list, s) => {
  let v = list[0][1];
  for (const [s0, x] of list) if (s >= s0) v = x; else break;
  return v;
};

export function createProfile(track) {
  const { count: N, ds, length } = track;
  const snap = snapper(track);
  const barriers = BARRIER.map(snap), faces = FACE.map(snap);
  const tables = {};
  for (const [key, sides] of Object.entries(NUMERIC)) {
    tables[key] = sides.map((rounded) => {
      const entries = snap(rounded);
      const raw = new Float64Array(N);
      let k = 0;
      for (let i = 0; i < N; i++) {
        const s = i * ds;
        while (k + 1 < entries.length && s >= entries[k + 1][0]) k++;
        const [s0, v0] = entries[k], [s1, v1] = entries[k + 1] ?? [length, entries[0][1]];
        raw[i] = s1 > s0 ? v0 + ((v1 - v0) * Math.min(1, (s - s0) / (s1 - s0))) : v0;
      }
      const smooth = smoothLoop(raw, SIGMA[key] / ds);
      const out = new Float64Array(N + 1);
      out.set(smooth);
      out[N] = out[0];
      return out;
    });
  }

  // How far the road-aligned verge mesh reaches beyond the road edge. Inside a
  // hairpin it stops short of the centre of curvature so it never folds.
  tables.reach = [LEFT, RIGHT].map((side) => {
    const raw = new Float64Array(N);
    const sign = side === LEFT ? 1 : -1;
    for (let i = 0; i < N; i++) {
      const hw = track.tables.W[i] / 2;
      let tight = 0;
      for (let k = -24; k <= 24; k += 4) tight = Math.max(tight, sign * track.tables.K[(i + k + N) % N]);
      raw[i] = Math.max(7, Math.min(24, 0.74 / Math.max(tight, 1e-4) - hw));
    }
    const out = new Float64Array(N + 1);
    const eroded = raw.map((_, i) => {
      let m = 24;
      for (let k = -20; k <= 20; k += 2) m = Math.min(m, raw[(i + k + N) % N]);
      return m;
    });
    out.set(smoothLoop(eroded, 9));
    out[N] = out[0];
    return out;
  });

  const at = (key, side, i, f) => {
    const t = tables[key][side];
    return t[i] + (t[i + 1] - t[i]) * f;
  };

  const named = Object.fromEntries(track.sections.map((q) => [q.name, q]));
  return {
    tables,
    at,
    valueAt: (key, side, s) => {
      const u = Math.min(Math.max(s, 0), length) / ds, i = Math.min(u | 0, N - 1);
      return at(key, side, i, u - i);
    },
    barrierAt: (side, s) => stepAt(barriers[side], s),
    faceAt: (side, s) => stepAt(faces[side], s),
    vergeAt: (side, s) => stepAt(VERGE[side], s),
    vergeRuns: (side) => VERGE[side].map(([s0, kind], k) => ({ s0, s1: VERGE[side][k + 1]?.[0] ?? length, kind })),
    barrierRuns: (side) => barriers[side].map(([s0, kind], k) => ({
      s0, s1: barriers[side][k + 1]?.[0] ?? length, kind,
    })),
    faceRuns: (side) => faces[side].map(([s0, kind], k) => ({
      s0, s1: faces[side][k + 1]?.[0] ?? length, kind,
    })),
    tunnel: { s0: named.tunnel.s0, s1: named.tunnel.s1 },
    bridge: { s0: named.bridge.s0, s1: named.bridge.s1 },
  };
}

// Tunnel lining and bridge deck cross-sections, plan distances from the centreline.
export const TUNNEL = {
  half: 5.75,        // inner wall
  wallHeight: 2.3,
  crown: 6.3,        // inner crown above the road
  thickness: 0.6,
  faceHalf: 10.5,    // portal face wall
  faceTop: 10.4,
  gutter: 0.35,
  walkSide: LEFT,    // raised walkway fills from the gutter to the wall
  walkHeight: 0.32,
  lampSpacing: 10,
};
export const BRIDGE = { edge: 0.62, curb: 0.24, depth: 2.3, pierSpacing: 40 };
