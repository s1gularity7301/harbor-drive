// Where paint, grit and wear go along the lap. Pure data and small functions,
// shared by the asphalt mesh, the laid markings and ground().
import { clamp } from '../core/math.js';
import { smoothLoop } from './trackLine.js';

// Tan anti-skid paving: warning bands, then a solid approach.
const GRIT = [
  [1338, 1341], [1350, 1353], [1361, 1364], [1371, 1374], [1382, 1436],
  [1741, 1744], [1753, 1756], [1764, 1767], [1774, 1777], [1785, 1838],
  [806, 809], [815, 818], [823, 826], [2196, 2199], [2205, 2208], [2213, 2216],
];

// [s, code]: 0 dashed white, 1 no lines (at crossings), 2 solid yellow.
// The dash under the car on the starting grid is left out.
const CENTRE = [[0, 0], [762, 2], [3452, 0], [3905, 2], [4345, 0], [4567, 1], [4578, 0]];
const INSET = [[0, 0.72], [770, 0.3], [2461, 0.45], [2762, 0.4], [4083, 0.5], [4330, 0.4], [4460, 0.72]];

// How light the surface is: [s, tone] from s on. New asphalt between the hairpins, old and
// rough under the trees.
const TONE = [[0, 1], [799, 0.96], [1358, 1.2], [1652, 1], [1917, 0.88], [2461, 1.04], [2762, 1], [3262, 1.1], [3560, 0.97], [4083, 1.08], [4330, 0.98]];

// Braking and traction zones: [from, to, strength].
const SKID = [
  [4500, 4588, 0.35], [0, 40, 0.5], [620, 850, 0.8], [1180, 1240, 0.3], [1320, 1500, 0.95], [1500, 1560, 0.45],
  [1720, 1870, 0.95], [1870, 1930, 0.4], [2130, 2290, 0.5], [2990, 3080, 0.4], [3180, 3240, 0.4], [3860, 3960, 0.45],
  [4320, 4470, 0.6],
];

export const CROSSINGS = [212, 508, 902, 1108];
export const CROSSING_LENGTH = 4;

const stepAt = (list, s) => {
  let v = list[0][1];
  for (const [s0, x] of list) if (s >= s0) v = x; else break;
  return v;
};

export function createMarks(track) {
  const { count: N, ds, length, tables } = track;
  const tight = smoothLoop(tables.K.subarray(0, N), 12 / ds), wide = smoothLoop(tables.K.subarray(0, N), 58 / ds);
  const skidRaw = new Float64Array(N);
  for (const [a, b, v] of SKID) for (let i = Math.ceil(a / ds); i < Math.min(N, b / ds); i++) skidRaw[i] = Math.max(skidRaw[i], v);
  const skid = smoothLoop(skidRaw, 14 / ds);
  const index = (s) => Math.floor((((s % length) + length) % length) / ds) % N;

  // Changes of shoulder width taper over sixteen metres.
  function inset(s) {
    for (let k = 1; k < INSET.length; k++) {
      const u = s - INSET[k][0];
      if (u > -8 && u < 8) return INSET[k - 1][1] + ((INSET[k][1] - INSET[k - 1][1]) * (u + 8)) / 16;
    }
    return stepAt(INSET, s);
  }

  return {
    // Where the paint or the paving changes from one metre to the next.
    breaks: [...GRIT.flat(), ...CENTRE.map(([s]) => s), ...CROSSINGS.flatMap((s) => [s - 3.4, s + CROSSING_LENGTH + 3.4])],
    grit: (s) => (GRIT.some(([a, b]) => s >= a && s <= b) ? 1 : 0),
    centre: (s) => (CROSSINGS.some((c) => s > c - 3.4 && s < c + CROSSING_LENGTH + 3.4) ? 1 : stepAt(CENTRE, s)),
    inset,
    tone: (s) => stepAt(TONE, s),
    skid: (s) => skid[index(s)],
    // Racing line across the road, -1..1 of the half width, + = left.
    line: (s) => clamp(tight[index(s)] * 58 - wide[index(s)] * 62, -0.62, 0.62),
    repairs: (s) => (s < 1230 || s > 4450 ? 1 : s < 2461 ? 0.45 : 0.25),
    // Paint under a wheel, for ground().
    painted(s, l, hw) {
      const edge = hw - inset(s), a = l < 0 ? -l : l;
      if (a > edge - 0.16 && a < edge) return true;
      if (a < 0.075) {
        const code = stepAt(CENTRE, s);
        return code === 2 || (code === 0 && s % 10 < 5);
      }
      for (let k = 0; k < CROSSINGS.length; k++) {
        const u = s - CROSSINGS[k];
        if (u > 0 && u < CROSSING_LENGTH) return ((a + 0.225) % 0.9) < 0.45;
      }
      return false;
    },
  };
}
