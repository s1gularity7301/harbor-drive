// Five spokes folded from one sheet: each has a valley that opens into a slot, and every
// fold is a straight line. The ridge is machined bright (what the numbers mean: car/wheels.js).
import { lerp } from '../../../core/math.js';
import { LIP } from '../../wheels.js';

const TAU = Math.PI * 2, SPOKES = 5;
const each = (visit) => Array.from({ length: SPOKES }, (_, s) => visit((s / SPOKES) * TAU)).flat();

// Half a spoke at its folds, from the nut to the edge of the rim. u: out along the spoke, below
// 0.01 measured from the edge of the rim. Then where outer edge, ridge and inner edge lie to
// the side (the inner one stays in the middle until the slot begins), how far the edges lie
// below the ridge, how far the ridge has come from the hub to the lip, and the depth of the walls
const FOLDS = [
  // u     outer   ridge   inner   outer   inner   rise   wall
  [0.0415, 0.0300, 0.0215, 0.0000, 0.0050, 0.0020, 0.000, 0.034],
  [0.0780, 0.0250, 0.0185, 0.0000, 0.0060, 0.0050, 0.030, 0.034],
  [0.1080, 0.0300, 0.0235, 0.0000, 0.0060, 0.0140, 0.090, 0.032],
  [0.1650, 0.0415, 0.0350, 0.0195, 0.0060, 0.0085, 0.250, 0.026],
  [-0.011, 0.0570, 0.0500, 0.0350, 0.0045, 0.0060, 1.000, 0.022],
  [0.0030, 0.0590, 0.0520, 0.0370, 0.0004, 0.0004, 1.000, 0.022], // flat on the lip
];
const LINE = 0.0017, SLOT = 3; // half the width of the bright line; the fold at which the slot is open

// folds: numbers of the folds; plain: without the small bevels along the edges
const half = (r0, hub, side, folds, plain) => {
  const rows = folds.map((k) => {
    const [at, o, m, i, dropO, dropI, rise, wall] = FOLDS[k], d = lerp(hub - 0.008, LIP, rise), open = k >= SLOT;
    const u = (v) => (at < 0.01 ? Math.sqrt((r0 + at) ** 2 - v * v) : at), b = plain ? 0 : 0.0012;
    const row = [[d + dropO + wall, u(o), o - 0.003, 0.35], [d + dropO + b, u(o), o, 0.85]];
    if (!plain) row.push([d + dropO, u(o - b), o - b]);
    row.push([d, u(m + LINE), m + LINE], [d, u(m - LINE), m - LINE]);
    if (!plain) row.push([d + dropI, u(i + b), open ? i + b : 0, open ? 1 : 0.7]);
    row.push([d + dropI + (open ? b : 0), u(i), i, open ? 0.85 : 0.7], [d + dropI + (open ? wall : 0), u(i), open ? i + 0.003 : 0, 0.35]);
    return side > 0 ? row : row.reverse().map(([a, c, v, light]) => [a, c, -v, light]);
  });
  // The bright line is the third strip from the outer edge, or the fourth
  const line = plain ? 2 : 3, strips = rows[0].length - 1;
  return { rows, edges: [side > 0 ? line : strips - 1 - line] };
};
const spokes = (r0, hub, folds, plain) => each((angle) => [1, -1].map((side) => ({ angle, ...half(r0, hub, side, folds, plain) })));

export const wheels = {
  hub: 0.066, hubRear: 0.108, valve: TAU / 10,
  color: '#5a5e65', barrel: '#26282b', edge: '#f4f6f7',
  full: (r0, q, hub) => spokes(r0, hub, q < 1 ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4, 5], q < 1),
  simple: (r, hub) => spokes(r, hub, [1, 3, 4], true),
  shadow(strip) {
    each((a) => {
      strip(0.10, a, 0.066, 0.32, a, 0.088);
      for (const f of [-1, 1]) strip(0.30, a + f * 0.17, 0.034, 0.75, a + f * 0.17, 0.032);
      return [];
    });
  },
};
