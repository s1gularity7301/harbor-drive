// The shape of the land as one pure height function, with no rendering.
//
//   natural(x, z)  hills relaxed over a coarse grid from ridge lines, valley
//                  lines and the road itself, cut by a coastline
//   ground         natural land clamped between the cut and fill slopes that
//                  start at the road's shelf, so road and terrain always agree
import { clamp, fbm2, hash2, lerp, noise2, saturate, smoothstep } from '../core/math.js';
import { LEFT, QUAY, RIGHT } from './trackProfile.js';

// Land outline: [x, z, cliff-top height, steepness of the shore].
const COAST = [
  [-520, 632, 3, 0.9], [330, 632, 3, 0.9], [372, 646, 3, 0.35], [430, 640, 4, 0.3], [520, 592, 6, 0.6],
  [612, 540, 9, 0.9], [705, 512, 11, 1.4], [800, 462, 14, 1.8], [880, 425, 15, 1.6], [935, 398, 8, 0.4],
  [985, 388, 5, 0.12], [1040, 420, 8, 0.5], [1120, 470, 30, 1.8], [1210, 462, 35, 2], [1300, 420, 30, 1.6],
  [1500, 470, 30, 1.2], [1720, 405, 40, 1], [1900, 380, 40, 0.9], [2080, 300, 30, 0.7], [2230, 330, 40, 1], [2360, 470, 40, 1.2],
  [2470, 610, 40, 1.5], [2560, 655, 40, 1.5], [2640, 560, 40, 1.1], [2830, 480, 30, 0.7], [3060, 560, 40, 0.9], [3290, 770, 40, 1.4],
  [3420, 790, 40, 1.4], [3600, 560, 40, 0.8], [5400, 700, 40, 0.7],
  [5400, -5400, 40, 0.7], [1500, -5400, 40, 0.7], [1650, -4100, 40, 0.7], [1150, -3300, 40, 0.7],
  [1420, -2500, 40, 0.8], [980, -1900, 40, 0.9], [1080, -1500, 40, 1], [800, -1080, 45, 1.5],
  [690, -820, 45, 2], [600, -640, 45, 2.2], [500, -480, 45, 2.4], [420, -350, 42, 2.4], [330, -278, 42, 2.6],
  // Headland straight ahead as the road leaves the tunnel.
  [262, -250, 42, 2.8], [206, -262, 40, 2.6], [192, -300, 37, 2.8], [170, -338, 47, 3.0], [136, -364, 39, 3.0],
  [112, -350, 44, 3.0], [120, -306, 38, 2.8], [126, -254, 38, 2.8], [98, -206, 36, 2.4], [58, -186, 34, 2.4],
  [18, -208, 34, 2.6], [-26, -236, 34, 2.8],
  // The one across the bay from it.
  [-62, -272, 33, 2.8], [-84, -318, 35, 3.0], [-112, -350, 41, 3.0], [-146, -342, 33, 3.0], [-150, -306, 34, 2.8],
  [-152, -262, 31, 2.8], [-196, -228, 30, 2.6], [-250, -214, 28, 2.6], [-296, -222, 25, 2.6],
  [-344, -262, 25, 2.8], [-384, -284, 33, 2.8], [-412, -262, 26, 2.6], [-404, -214, 24, 2.6], [-392, -154, 22, 2.6],
  [-408, -108, 22, 2.4], [-470, -76, 21, 2.4], [-528, -62, 20, 2.4],
  [-582, -84, 21, 2.6], [-626, -78, 25, 2.6], [-640, -44, 20, 2.4], [-618, 6, 18, 2.4], [-664, 58, 17, 2.4],
  // Dragon's back: a low neck and a high knob, against the evening sea.
  [-716, 74, 13, 2.4], [-764, 62, 11, 2.6], [-806, 44, 24, 3.0], [-846, 56, 29, 3.0], [-866, 88, 21, 2.8],
  [-838, 112, 26, 3.0], [-790, 112, 11, 2.6], [-748, 134, 13, 2.4], [-742, 176, 16, 2.6], [-770, 214, 17, 2.8],
  [-786, 240, 14, 2.8], [-756, 268, 14, 2.6], [-706, 292, 11, 1.9], [-654, 302, 12, 1.8], [-604, 322, 12, 1.5],
  [-572, 362, 4, 0.2], [-564, 404, 4, 0.16], [-592, 436, 10, 1.4], [-634, 462, 13, 2.0], [-684, 484, 9, 1.9],
  // The cape beyond the bridge.
  [-736, 476, 14, 2.4], [-780, 488, 19, 2.6], [-804, 520, 10, 2.6], [-778, 552, 12, 2.2], [-726, 566, 8, 1.6],
  [-672, 584, 5, 1.2],
  [-620, 610, 4, 1.0], [-570, 628, 3, 1.0],
];

// Ridge and valley lines [x, z, height] that steer the relaxed surface.
const LINES = [
  { w: 1.6, p: [[-600, 210, 34], [-470, 235, 66], [-300, 200, 98], [-130, 190, 122], [30, 150, 128], [170, 100, 146],
    [300, 60, 168], [410, 10, 158], [490, -60, 128], [545, -145, 104], [575, -240, 112], [650, -370, 150],
    [800, -500, 205], [1000, -640, 270]] },
  { w: 1.3, p: [[170, 100, 146], [140, 230, 104], [110, 350, 62], [95, 450, 30]] },
  { w: 1.3, p: [[-300, 200, 98], [-320, 330, 70], [-340, 440, 36], [-350, 510, 14]] },
  { w: 1.2, p: [[410, 10, 158], [470, 110, 120], [480, 230, 82], [440, 340, 46], [400, 430, 20]] },
  { w: 1.2, p: [[545, -110, 106], [640, -40, 92], [720, -25, 90], [775, -40, 84]] },
  { w: 1.5, p: [[1010, -330, 190], [1080, -140, 196], [1130, 40, 176], [1160, 200, 132], [1190, 330, 80]] },
  { w: 1.5, p: [[1190, -100, 210], [1300, 60, 190], [1380, 240, 140]] },
  // valleys
  { w: 1.0, p: [[-120, 500, 8], [-110, 400, 26], [-90, 300, 62]] },
  { w: 1.0, p: [[260, 500, 10], [290, 380, 34], [310, 260, 78]] },
  { w: 1.2, p: [[-560, 385, 1.5], [-500, 400, 6], [-440, 370, 18], [-400, 320, 38]] },
  { w: 1.2, p: [[760, -250, 74], [860, -190, 62], [945, -80, 52], [965, 60, 40], [985, 200, 18], [988, 340, 4]] },
];

// Height of the ridge above the road along the tunnel, from the first portal.
const COVER = [[0, 9.8], [10, 13], [35, 24], [100, 38], [150, 41], [205, 36], [262, 24], [290, 13], [300, 9.8]];

// Land across the bay: ridge segments [x, z, height, half-width] pairs.
const ISLANDS = [
  [[-3500, 2300, 150, 620], [-2700, 2750, 260, 780]], [[-2700, 2750, 260, 780], [-1750, 3150, 120, 520]],
  [[-1750, 3150, 120, 520], [-1250, 3420, 40, 260]],
  [[1500, 3300, 60, 320], [2300, 3000, 210, 620]], [[2300, 3000, 210, 620], [3500, 2700, 300, 820]],
  [[-3700, -900, 240, 700], [-3300, -1900, 330, 820]], [[-3300, -1900, 330, 820], [-2500, -2900, 180, 620]],
  [[-1420, -620, 46, 150], [-1330, -500, 22, 110]], [[-60, 1580, 26, 120], [60, 1640, 16, 90]],
];

// The mountain that closes the view along the quay: its crest and the spurs that run
// down to the sea and to the town, as [x, z, height].
const MOUNTAIN = [
  [[4900, -800, 300], [4300, -480, 420], [3860, -210, 470], [3660, -150, 452], [3480, -70, 505], [3360, -10, 492], [3230, 40, 440],
    [3100, 95, 458], [2980, 170, 398], [2880, 225, 338], [2770, 290, 352], [2700, 365, 290], [2620, 455, 196], [2560, 550, 118], [2510, 625, 52]],
  [[3860, -210, 470], [3740, 60, 340], [3620, 300, 262], [3530, 480, 232], [3420, 640, 132], [3350, 750, 52]],
  [[3480, -70, 505], [3180, -190, 420], [2880, -170, 340], [2560, -40, 262], [2330, 90, 214], [2150, 190, 118], [2060, 270, 44]],
  [[2880, -170, 340], [2620, -380, 372], [2300, -520, 300], [1960, -420, 262], [1700, -260, 214]],
  [[3100, 95, 458], [2960, 330, 214], [2850, 440, 74]],
];

// Which side of each outline edge the land is on: +1 or -1.
const inland = COAST.reduce((sum, a, i) => { const b = COAST[(i + 1) % COAST.length]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0) > 0 ? -1 : 1;

const GRID = { x0: -1000, z0: -1000, h: 10, nx: 251, nz: 201 };
const SEA_FLOOR = -13;

// Distance to the outline, + on land, with the shore's steepness and height there.
// Points close together share their nearest edges, so each square of land only
// tries the few edges that can matter to it.
const EDGES = COAST.map((b, i) => {
  const a = COAST[(i + COAST.length - 1) % COAST.length], ex = b[0] - a[0], ez = b[1] - a[1];
  return { a, b, ex, ez, q: ex * ex + ez * ez };
});
const squares = new Map();
let lastC = NaN, lastR = NaN, last = null;
function edgesNear(x, z) {
  // Beyond the bay points lie further apart, so there the squares are larger.
  const away = Math.abs(x) < 1600 && Math.abs(z) < 1600 ? 0 : 4096, SQUARE = away ? 640 : 80;
  const c = Math.floor(x / SQUARE) + away, r = Math.floor(z / SQUARE);
  if (c === lastC && r === lastR) return last;
  const key = c * 65536 + r;
  let found = squares.get(key);
  if (!found) {
    const mx = (c - away + 0.5) * SQUARE, mz = (r + 0.5) * SQUARE;
    const gaps = EDGES.map(({ a, ex, ez, q }) => {
      const px = mx - a[0], pz = mz - a[1], t = saturate((px * ex + pz * ez) / q);
      return Math.hypot(px - ex * t, pz - ez * t);
    });
    const reach = Math.min(...gaps) + SQUARE * Math.SQRT2 + 0.01;
    found = {
      near: EDGES.filter((_, i) => gaps[i] <= reach),
      // Edges that a line running along x through this square can cross.
      level: EDGES.filter(({ a, b }) => Math.min(a[1], b[1]) <= (r + 1) * SQUARE && Math.max(a[1], b[1]) >= r * SQUARE),
    };
    squares.set(key, found);
  }
  lastC = c; lastR = r; last = found;
  return found;
}
const coastDistance = (x, z, out) => {
  const { near, level } = edgesNear(x, z);
  let best = Infinity, inside = false;
  for (let i = 0; i < near.length; i++) {
    const { a, b, ex, ez, q } = near[i];
    const px = x - a[0], pz = z - a[1], t = saturate((px * ex + pz * ez) / q);
    const dx = px - ex * t, dz = pz - ez * t, d = dx * dx + dz * dz;
    if (d < best) { best = d; out.steep = lerp(a[3], b[3], t); out.top = lerp(a[2], b[2], t); }
  }
  for (let i = 0; i < level.length; i++) {
    const { a, b } = level[i];
    if ((b[1] > z) !== (a[1] > z) && x < ((a[0] - b[0]) * (z - b[1])) / (a[1] - b[1]) + b[0]) inside = !inside;
  }
  out.d = inside ? Math.sqrt(best) : -Math.sqrt(best);
  return out;
};

const box = (x, a, b, e) => smoothstep(a - e, a + e, x) * (1 - smoothstep(b - e, b + e, x));
const softMin = (a, b, k) => {
  const h = saturate(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};

// Land beyond the grid, `d` metres in from the shore.
function farHills(x, z, d) {
  const r = Math.hypot(x - 250, z);
  const n = fbm2(x / 900 + 31.7, z / 900 - 12.3, 5);
  const ridge = 1 - Math.abs(2 * n - 1);
  const m = fbm2(x / 260 - 3.1, z / 260 + 8.8, 3);
  const mass = 0.35 + 1.15 * smoothstep(0.28, 0.72, noise2(x / 1300 + 7.4, z / 1300 + 2.2));
  let h = 50 + (90 + 240 * smoothstep(900, 3400, r) * mass) * ridge * ridge + 46 * (m - 0.4);
  if (x > 1500 && z > -1700) {
    // Gullies between small ribs: the distance to a crest is measured along a crooked way.
    const wx = x + 150 * (m - 0.5), wz = z + 150 * (fbm2(x / 240 + 40, z / 240 - 7, 3) - 0.5);
    const rib = 1 - Math.abs(2 * fbm2(x / 330 + 5.5, z / 330 - 21, 4) - 1);
    let top = 0;
    for (const p of MOUNTAIN) for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], ex = b[0] - a[0], ez = b[1] - a[1];
      const t = saturate(((wx - a[0]) * ex + (wz - a[1]) * ez) / (ex * ex + ez * ez));
      const crest = lerp(a[2], b[2], t), dx = wx - a[0] - ex * t, dz = wz - a[1] - ez * t;
      if (crest <= top) continue;
      const away = (Math.sqrt(dx * dx + dz * dz + 8100) - 90) / (260 + 1.15 * crest);
      if (away < 1) top = Math.max(top, crest * (1 - away) ** (1.1 + 0.8 * (1 - rib)));
    }
    const k = smoothstep(1500, 1900, x) * smoothstep(-1700, -1200, z);
    h = lerp(h, softMin(h, 60, 40) * 0.8 + 26 * (rib - 0.6), k);
    h = -softMin(-h, -(top + 34 * (rib - 0.62) * smoothstep(20, 160, top)), 30);
  }
  // Slopes ease off towards the sea, sooner in one place than in the next.
  const reach = 90 + 420 * smoothstep(0.3, 0.7, noise2(x / 410 - 6, z / 410 + 15));
  return 26 + (h - 26) * (0.25 + 0.75 * (1 - Math.exp(-Math.max(0, d) / reach)));
}

// Relax the hills: weighted height constraints under a stretched membrane.
function relax(track, profile, dist) {
  const levels = [4, 2, 1];
  let prev = null, prevSize = null;
  const samples = [];
  const put = (x, z, v, w) => samples.push(x, z, v, w);

  for (const { w, p } of LINES) {
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8);
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        put(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), w);
      }
    }
  }
  const o = {};
  const { tunnel, bridge } = profile;
  for (let s = 0; s < track.length; s += 4) {
    track.sample(s, o);
    const { x, y, z } = o.pos, hw = o.width / 2;
    const n = 1 / Math.hypot(o.tangent.x, o.tangent.z), lx = o.tangent.z * n, lz = -o.tangent.x * n;
    if (s > bridge.s0 && s < bridge.s1) continue;
    if (s > tunnel.s0 && s < tunnel.s1) {
      const u = s - tunnel.s0;
      let k = 1;
      while (k < COVER.length - 1 && u > COVER[k][0]) k++;
      const cover = lerp(COVER[k - 1][1], COVER[k][1], saturate((u - COVER[k - 1][0]) / (COVER[k][0] - COVER[k - 1][0])));
      for (const l of [-18, -9, 0, 9, 18]) put(x + lx * l, z + lz * l, y + cover, 1.6);
      continue;
    }
    for (const side of [LEFT, RIGHT]) {
      const sign = side === LEFT ? 1 : -1, bend = sign * o.curvature;
      const near = profile.valueAt('near', side, s), far = profile.valueAt('far', side, s);
      const shelf = profile.valueAt('shelf', side, s);
      if (bend * (hw + 6) < 0.75) put(x + lx * sign * (hw + 6), z + lz * sign * (hw + 6), y + near, 2);
      if (shelf > 12) {
        const l = sign * (hw + shelf);
        put(x + lx * l, z + lz * l, y + far, 1.4);
      } else if (bend * (hw + 34) < 0.7) {
        put(x + lx * sign * (hw + 34), z + lz * sign * (hw + 34), y + far, 1);
      }
    }
  }

  for (const step of levels) {
    const nx = Math.floor((GRID.nx - 1) / step) + 1, nz = Math.floor((GRID.nz - 1) / step) + 1;
    const h = GRID.h * step;
    const N = new Float32Array(nx * nz), W = new Float32Array(nx * nz), V = new Float32Array(nx * nz);
    for (let i = 0; i < samples.length; i += 4) {
      const fx = (samples[i] - GRID.x0) / h, fz = (samples[i + 1] - GRID.z0) / h;
      const c = Math.floor(fx), r = Math.floor(fz);
      if (c < 0 || r < 0 || c >= nx - 1 || r >= nz - 1) continue;
      for (let q = 0; q < 4; q++) {
        const cc = c + (q & 1), rr = r + (q >> 1);
        const w = (q & 1 ? fx - c : 1 - fx + c) * (q >> 1 ? fz - r : 1 - fz + r) * samples[i + 3];
        W[rr * nx + cc] += w;
        V[rr * nx + cc] += w * samples[i + 2];
      }
    }
    for (let r = 0; r < nz; r++) {
      for (let c = 0; c < nx; c++) {
        const k = r * nx + c, g = r * step * GRID.nx + c * step;
        const d = dist.d[g], top = dist.top[g];
        if (r === 0 || c === 0 || r === nz - 1 || c === nx - 1) {
          N[k] = d > 0 ? farHills(GRID.x0 + c * h, GRID.z0 + r * h, d) : top;
        } else {
          // The shore keeps its cliff-top height; open water just idles there.
          const pull = d < -20 ? 0.6 : Math.abs(d - 14) < 12 ? 0.5 : 0;
          W[k] += pull;
          V[k] += pull * top;
          if (prev) {
            const pc = c / 2, pr = r / 2, c0 = Math.min(pc | 0, prevSize[0] - 2), r0 = Math.min(pr | 0, prevSize[1] - 2);
            const a = pc - c0, b = pr - r0, q = r0 * prevSize[0] + c0;
            N[k] = lerp(lerp(prev[q], prev[q + 1], a), lerp(prev[q + prevSize[0]], prev[q + prevSize[0] + 1], a), b);
          } else N[k] = W[k] > 0 ? V[k] / W[k] : 40;
        }
      }
    }
    const omega = 1.75, passes = step === 1 ? 70 : 160;
    // The rim stays as it is; the rest settles between its neighbours.
    const share = Float64Array.from(W, (w) => 1 / (4 + w));
    for (let it = 0; it < passes; it++) {
      const om = it > passes - 8 ? 1 : omega;
      for (let r = 1; r < nz - 1; r++) {
        const first = r * nx + 1, e = first + nx - 2;
        let west = N[first - 1], here = N[first];
        for (let k = first; k < e; k++) {
          const east = N[k + 1];
          west = here + om * ((west + east + N[k - nx] + N[k + nx] + V[k]) * share[k] - here);
          N[k] = west;
          here = east;
        }
      }
    }
    prev = N;
    prevSize = [nx, nz];
  }
  return prev;
}

// `crowns` shapes single tree tops in the far woods, for meshes fine enough to show them.
export function createField(track, profile, { crowns: bumpy = true } = {}) {
  const { nx, nz, h: cell, x0, z0 } = GRID;
  const dist = { d: new Float32Array(nx * nz), steep: new Float32Array(nx * nz), top: new Float32Array(nx * nz) };
  const tmp = { d: 0, steep: 1, top: 0 };
  for (let r = 0; r < nz; r++) {
    for (let c = 0; c < nx; c++) {
      const k = r * nx + c;
      coastDistance(x0 + c * cell, z0 + r * cell, tmp);
      dist.d[k] = tmp.d; dist.steep[k] = tmp.steep; dist.top[k] = tmp.top;
    }
  }
  const hills = relax(track, profile, dist);
  const { tunnel, bridge } = profile;

  // Uniform cubic B-spline over the relaxed grid: curvature-continuous slopes.
  function hillAt(fx, fz) {
    const c = clamp(Math.floor(fx), 1, nx - 3), r = clamp(Math.floor(fz), 1, nz - 3);
    const u = fx - c, v = fz - r, u2 = u * u, v2 = v * v, u3 = u2 * u, v3 = v2 * v;
    const a0 = (1 - 3 * u + 3 * u2 - u3) / 6, a1 = (4 - 6 * u2 + 3 * u3) / 6, a2 = (1 + 3 * u + 3 * u2 - 3 * u3) / 6, a3 = u3 / 6;
    const b0 = (1 - 3 * v + 3 * v2 - v3) / 6, b1 = (4 - 6 * v2 + 3 * v3) / 6, b2 = (1 + 3 * v + 3 * v2 - 3 * v3) / 6, b3 = v3 / 6;
    let k = (r - 1) * nx + c - 1;
    let sum = b0 * (a0 * hills[k] + a1 * hills[k + 1] + a2 * hills[k + 2] + a3 * hills[k + 3]);
    k += nx; sum += b1 * (a0 * hills[k] + a1 * hills[k + 1] + a2 * hills[k + 2] + a3 * hills[k + 3]);
    k += nx; sum += b2 * (a0 * hills[k] + a1 * hills[k + 1] + a2 * hills[k + 2] + a3 * hills[k + 3]);
    k += nx; sum += b3 * (a0 * hills[k] + a1 * hills[k + 1] + a2 * hills[k + 2] + a3 * hills[k + 3]);
    return sum;
  }

  // Details of the last evaluation, for materials and masks.
  const info = {
    height: 0, canopy: 0, terrace: 0, coast: 0, steep: 0, onRoad: false, side: LEFT, d: 0, s: 0, cut: 0, quay: false,
    island: false, terraceBase: 0, scar: 0,
  };

  const terraceMask = (x, z) => Math.max(
    box(x, 612, 838, 14) * box(z, 100, 186, 10),
    box(x, 596, 830, 14) * box(z, 214, 318, 12),
  );
  const TERRACE_STEP = 1.9;

  // Rounded tree crowns, one per jittered 9 m cell: only for woods far from the road.
  function crowns(x, z) {
    const s = 9, cx = Math.floor(x / s), cz = Math.floor(z / s);
    let best = 0;
    for (let r = -1; r <= 1; r++) {
      for (let c = -1; c <= 1; c++) {
        const ix = cx + c, iz = cz + r, a = hash2(ix, iz), b = hash2(ix + 911, iz - 377);
        const dx = x - (ix + 0.2 + 0.6 * a) * s, dz = z - (iz + 0.2 + 0.6 * b) * s;
        const R = 5.2 + 2.6 * b, q = 1 - (dx * dx + dz * dz) / (R * R);
        if (q > 0) best = Math.max(best, Math.sqrt(q) * (0.62 + 0.5 * a));
      }
    }
    return best;
  }

  // Bare natural land. `clear` is the distance beyond the roadside shelf.
  let slips = 0; // set where the land lies open beside the road
  function natural(x, z, clear) {
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    const edge = Math.min(fx - 1.5, fz - 1.5, nx - 2.5 - fx, nz - 2.5 - fz);
    let base, d, steep;
    if (edge > 0) {
      base = hillAt(fx, fz);
      const c = fx | 0, r = fz | 0, a = fx - c, b = fz - r, k = r * nx + c;
      d = lerp(lerp(dist.d[k], dist.d[k + 1], a), lerp(dist.d[k + nx], dist.d[k + nx + 1], a), b);
      steep = lerp(lerp(dist.steep[k], dist.steep[k + 1], a), lerp(dist.steep[k + nx], dist.steep[k + nx + 1], a), b);
      if (edge < 14) base = lerp(farHills(x, z, d), base, smoothstep(0, 14, edge));
    } else {
      coastDistance(x, z, tmp);
      d = tmp.d; steep = tmp.steep;
      base = farHills(x, z, d);
    }
    info.steep = steep;

    const wild = smoothstep(3, 46, clear);
    const terrace = clear > 2 ? terraceMask(x, z) * smoothstep(2, 7, clear) : 0;
    info.terrace = terrace;
    info.terraceBase = base;
    if (terrace > 0.001) {
      const q = base / TERRACE_STEP, f = q - Math.floor(q);
      const stepped = (Math.floor(q) + smoothstep(0.8, 1, f)) * TERRACE_STEP;
      base = lerp(base, stepped, terrace);
    }
    if (wild > 0) {
      const amp = wild * (1 - terrace);
      const n = fbm2(x / 95 + 5.2, z / 95 + 1.7, 3) - 0.47;
      const gully = Math.abs(noise2(x / 46 - 7.7, z / 46 + 3.3) * 2 - 1);
      base += amp * (17 * n - 4.2 * (1 - gully) * (1 - gully) + 1.4 * (noise2(x / 11, z / 11) - 0.5));
    }

    // Shore: crags on steep coasts, smooth on beaches.
    let shore = d;
    // Slips: the turf has let go, and the ground lies lower behind a ragged edge.
    info.scar = 0;
    if (slips > 0 && clear > 4 && clear < 130 && terrace < 0.3) { // the coarse grids only show the bare earth
      const q = 0.68 * noise2(x / 17 + 21, z / 17 - 9) + 0.32 * noise2(x / 5.3 - 4, z / 5.3 + 31);
      info.scar = smoothstep(0.6, 0.64, q) * smoothstep(4, 9, clear) * (1 - smoothstep(90, 130, clear));
      if (bumpy) base += slips * (1.5 * (noise2(x / 7.7 + 2, z / 7.7 + 51) - 0.5) * smoothstep(4, 16, clear) - 0.9 * info.scar);
    }
    const wildShore = (z > 600 && x > -540 && x < 350) ? 0 : saturate(steep - 0.5);
    if (wildShore > 0 && d < 90 && d > -40) {
      const near = smoothstep(-40, -8, d);
      const big = noise2(x / 34 + 40, z / 34 - 8) - 0.5, mid = noise2(x / 13 + 9, z / 13 + 77) - 0.5;
      const fine = noise2(x / 5.1, z / 5.1) - 0.5;
      shore += wildShore * near * (15 * big + 7.5 * mid + 2.4 * fine);
      if (steep > 1.6) {
        // Clefts eroded along joints: they bite the foot and notch the rim.
        const rift = 1 - Math.abs(2 * noise2(x / 31 - 13.7 + 0.5 * mid, z / 31 + 5.2) - 1);
        const cleft = smoothstep(0.8, 0.98, rift) * smoothstep(1.6, 2.2, steep) * near * (1 - smoothstep(30, 70, d));
        shore -= 11 * cleft;
        // The rim is broken ground, not the lip of a shelf.
        const rim = smoothstep(1.6, 2.2, steep) * (1 - smoothstep(24, 58, d));
        base += rim * (9 * (noise2(x / 23 + 4.4, z / 23 - 31) - 0.5) + 4 * mid - 7 * cleft);
      }
    }
    info.coast = shore;
    let h;
    if (shore > 0) {
      let rise = shore * steep + 0.9 * Math.max(0, shore - 28); // the shore only shapes the shore
      // Lava flows: steep risers over benches, tilted and never quite level.
      if (steep > 1.2) {
        const thick = 7.5, lift = rise / thick + 0.9 * noise2(x / 27, z / 27) + (x * 0.6 - z) / 420;
        const f = lift - Math.floor(lift), hard = 0.75 * smoothstep(1.2, 2, steep);
        rise += hard * thick * (smoothstep(0.25, 0.85, f) - f);
      }
      // Fallen blocks along the foot.
      const rubble = smoothstep(1.2, 2, steep) * (1 - smoothstep(5, 9, shore));
      if (rubble > 0) rise = lerp(rise, Math.min(rise, 0.3 + 0.22 * shore + 3.4 * Math.max(0, noise2(x / 3.7, z / 3.7) - 0.42)), rubble);
      h = softMin(base, -0.6 + rise, 1.6);
    } else {
      h = Math.max(SEA_FLOOR, -0.6 + 0.3 * shore + 0.0009 * shore * Math.abs(shore) * 0.2);
    }
    info.island = false;
    if (edge <= 0 || shore < -300) {
      for (const [a, b] of ISLANDS) {
        const ex = b[0] - a[0], ez = b[1] - a[1], t = saturate(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez));
        const w = lerp(a[3], b[3], t), dd = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t) / w;
        if (dd < 1.4) {
          const n = fbm2(x / 330 + 3, z / 330, 4), k = dd + 0.7 * (n - 0.5);
          const top = lerp(a[2], b[2], t) * (0.62 + 0.76 * fbm2(x / 520 - 9, z / 520 + 4, 3));
          const y = -14 + (top + 14) * (1 - Math.pow(Math.max(0, k), 1.6));
          if (y > h) { h = y; info.island = y > 2; }
        }
      }
    }

    // Closed woods away from the road, seen as crowns rather than bare slopes.
    let cover = 0;
    if (h > 5 && (clear > 34 || info.island)) {
      const ragged = 16 * (noise2(x / 37 + 60, z / 37) - 0.5);
      cover = smoothstep(38, 42, clear + ragged) * smoothstep(4.5, 8, h) * smoothstep(13, 17, shore + ragged * 0.6);
      if (info.island) cover = smoothstep(8, 14, h);
      cover *= 1 - smoothstep(0.02, 0.3, terraceMask(x, z));
      // A few open pastures and clearings.
      cover *= 1 - smoothstep(0.66, 0.7, noise2(x / 120 - 14, z / 120 + 50)) * (1 - smoothstep(110, 150, h));
    }
    info.canopy = cover;
    if (cover > 0.01) h += cover * (3.4 + 5.6 * (bumpy ? crowns(x, z) : 0.62));
    return h;
  }

  // Paved strip beside the road, relative to the road edge height.
  // Returns the height at distance d, or the strip's end height if beyond it.
  const strip = { width: 0, end: 0, gutter: 0, kerb: 0, dip: 0, top: 0 };
  function readStrip(side, i, f) {
    const kerb = profile.at('kerb', side, i, f), full = kerb > 0.1 ? 1 : kerb * 10;
    strip.gutter = profile.at('gutter', side, i, f);
    strip.kerb = kerb;
    strip.dip = -0.03 * full;
    strip.top = strip.gutter + 0.04 + 0.16 * full;
    strip.width = strip.top + profile.at('walk', side, i, f);
    strip.end = kerb;
    return strip;
  }
  function stripHeight(d) {
    const { gutter, kerb, dip, top } = strip;
    if (d <= gutter) return dip * (d / gutter);
    if (d <= gutter + 0.04) return dip + ((kerb - dip) * (d - gutter)) / 0.04;
    return kerb + 0.012 * Math.max(0, Math.min(d, strip.width) - top);
  }

  // Rock faces are blasted, not planed: the face wanders and steps as it climbs.
  const rockiness = [LEFT, RIGHT].map((side) => {
    const out = new Float32Array(track.count + 1);
    for (const { s0, s1, kind } of profile.faceRuns(side)) {
      if (kind !== 'rock') continue;
      for (let i = Math.ceil(s0 / track.ds); i <= s1 / track.ds; i++) {
        const s = i * track.ds;
        out[i] = smoothstep(s0, s0 + 9, s) * (1 - smoothstep(s1 - 9, s1, s));
      }
    }
    return out;
  });
  function craggy(side, s, over, i, f) {
    const amount = lerp(rockiness[side][i], rockiness[side][i + 1], f);
    if (amount < 0.01) return over;
    const k = side * 57;
    const n = 2.3 * (noise2(s / 9.5 + k, over / 5) - 0.5) + 1.5 * (noise2(s / 3.4 + k, over / 1.7 + 9) - 0.5)
      + 0.42 * Math.sin(over * 2.6 + 3 * noise2(s / 14, k));
    return over + amount * n * smoothstep(0, 1.2, over);
  }

  // Ground beyond the road edge at a located point (|l| >= hw).
  function roadside(at, x, z) {
    const side = at.l > 0 ? LEFT : RIGHT, sign = side === LEFT ? 1 : -1;
    const { i, f, s } = at, d = sign * at.l - at.hw;
    slips = s > 1240 && s < 4380 ? smoothstep(1240, 1300, s) * (1 - smoothstep(4330, 4380, s)) : 0;
    info.side = side; info.d = d; info.s = s; info.cut = 0; info.canopy = 0; info.terrace = 0; info.quay = false;
    info.onRoad = false;
    const inTunnel = s > tunnel.s0 && s < tunnel.s1;
    const past = s > bridge.s0 && s < bridge.s1 ? Math.min(s - bridge.s0, bridge.s1 - s) : 0;
    if (inTunnel) {
      const over = Math.max(d, Math.min(s - tunnel.s0, tunnel.s1 - s) - 4);
      info.d = over + 12; // hillside above the bore, not roadside
      let h = natural(x, z, over);
      // Broken ground over the portals: knolls with the rock coming through.
      const mouth = Math.min(s - tunnel.s0, tunnel.s1 - s), k = smoothstep(0.8, 6, mouth) * (1 - smoothstep(34, 60, mouth)) * (1 - smoothstep(40, 80, Math.abs(at.l)));
      if (k > 0) {
        const q = 1 - Math.abs(2 * noise2(x / 12.5 + 3, z / 12.5 - 6) - 1), r = noise2(x / 4.3 - 8, z / 4.3 + 2) - 0.5;
        if (bumpy) h += k * (3.2 * q * q + 1.1 * r);
        info.scar = Math.max(info.scar, k * smoothstep(0.5, 0.72, q + 0.5 * r));
      }
      return (info.height = h);
    }

    const e = at.y + sign * at.hw * at.tb;
    if (side === RIGHT && z > 560 && x > QUAY.x0 && x < QUAY.x1 && z < QUAY.edgeZ && d < 60) {
      readStrip(side, i, f);
      info.quay = d > strip.width;
      const lip = e + stripHeight(d);
      info.height = d <= strip.width ? lip : lerp(lip, QUAY.deckY, smoothstep(0, 1.2, d - strip.width));
      return info.height;
    }
    if (side === RIGHT && z >= QUAY.edgeZ && x > QUAY.x0 && x < QUAY.x1) {
      return (info.height = Math.min(-4.2, natural(x, z, d))); // dredged berth
    }
    // Below the bridge deck the bank drops clear of the slab at once.
    if (past > 0 && d < 1.2) {
      const under = at.y + at.l * at.tb - 0.9 - 1.15 * past;
      info.cut = 0;
      return (info.height = Math.min(under, natural(x, z, past)));
    }
    readStrip(side, i, f);
    const pastEdge = past > 0 ? Math.max(past - 1.5, 0) * 1.15 : 0;
    if (d <= strip.width && past === 0) return (info.height = e + stripHeight(d));
    const shelf = Math.max(profile.at('shelf', side, i, f), strip.width);
    const end = e + strip.end + 0.012 * (strip.width - strip.top);
    const fall = shelf > 5 ? 0.006 : 0.03;
    const level = end - fall * Math.min(d - strip.width, shelf - strip.width) - pastEdge;
    const run = d - shelf;
    if (run <= 0 && past === 0) return (info.height = level);

    const land = natural(x, z, Math.max(run, past));
    const over = Math.max(run, 0);
    const fill = level - profile.at('down', side, i, f) * over - 2 * Math.max(0, over - 14);
    let cut = Infinity;
    if (past === 0) {
      const wall = profile.at('wall', side, i, f), foot = wall / 9;
      cut = over < foot ? (level + (wall * over) / foot)
        : level + wall + profile.at('up', side, i, f) * (craggy(side, s, over, i, f) - foot)
            + 4 * Math.max(0, over - 30);
    } else cut = level + pastEdge - 0.35 * past + profile.at('up', side, i, f) * over; // a bank as beside the road, not a hill at the railing
    // How strongly the cut is holding the hill back: steers rock and concrete.
    info.cut = land > cut ? saturate((land - cut) * 0.6 + 0.4) : 0;
    let h = land;
    const k = Math.min(0.9, 0.12 + 0.25 * over);
    if (cut < Infinity) h = land > cut + k ? cut : land < cut - k ? land : softMin(land, cut, k);
    if (h < fill + k) h = h < fill - k ? fill : -softMin(-h, -fill, k);
    if (info.cut > 0.5 || h > land + 0.5) info.canopy *= 0;
    return (info.height = h);
  }

  // Terrain at any point: the ridge above the tunnel, the inlet below the bridge.
  function height(x, z) {
    if (x < track.bounds.minX || x > track.bounds.maxX || z < track.bounds.minZ || z > track.bounds.maxZ) {
      // Open country, out of reach of any roadside.
      slips = 0;
      info.at = null; info.onRoad = false; info.d = 500; info.s = 0; info.side = LEFT; info.cut = 0; info.quay = false;
      return (info.height = natural(x, z, 500));
    }
    const at = track.locate(x, z, -1);
    info.at = at;
    const d = Math.abs(at.l) - at.hw;
    if (d < 0) {
      const structure = (at.s > tunnel.s0 && at.s < tunnel.s1) || (at.s > bridge.s0 && at.s < bridge.s1);
      if (!structure) {
        info.onRoad = true; info.d = d; info.s = at.s; info.side = at.l > 0 ? LEFT : RIGHT; info.cut = 0; info.canopy = 0; info.terrace = 0; info.quay = false;
        return (info.height = at.y + at.l * at.tb);
      }
    }
    return roadside(at, x, z);
  }

  return {
    height, roadside, info, readStrip, stripHeight, terraceMask, TERRACE_STEP, hillAt: (x, z) => hillAt((x - x0) / cell, (z - z0) / cell),
    // Points along the outline, `step` metres apart, with the way inland.
    *shoreline(step) {
      for (let i = 0; i < COAST.length; i++) {
        const a = COAST[i], b = COAST[(i + 1) % COAST.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len > 200) continue; // open country
        const nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len;
        for (let q = step / 2; q < len; q += step) {
          const t = q / len;
          yield { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), nx: nx * inland, nz: nz * inland, steep: lerp(a[3], b[3], t) };
        }
      }
    },
    grid: GRID,
  };
}
